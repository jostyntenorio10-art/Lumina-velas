import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  commercialSettings,
  customers,
  orderItems,
  orderStatusHistory,
  orders,
  payments,
  transactionReferences,
} from '../db/schema.ts';
import { dispatchOrderNotifications } from './notificationService.ts';

export type KushkiEnvironment = 'sandbox' | 'production';

export type PaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'APPROVED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export function getKushkiConfig() {
  const privateKey = process.env['KUSHKI_PRIVATE_KEY']?.trim() || '';
  const publicKey = process.env['KUSHKI_PUBLIC_KEY']?.trim() || '';
  const merchantId = process.env['KUSHKI_MERCHANT_ID']?.trim() || '';
  const rawEnv = (process.env['KUSHKI_ENVIRONMENT']?.trim() || 'sandbox').toLowerCase();
  const environment: KushkiEnvironment =
    rawEnv === 'production' || rawEnv === 'prod' ? 'production' : 'sandbox';
  const baseUrl =
    environment === 'production'
      ? 'https://api.kushkipagos.com'
      : 'https://api-uat.kushkipagos.com';
  const webhookSecret = process.env['WEBHOOK_SECRET']?.trim() || '';

  return {
    configured: Boolean(privateKey && publicKey),
    hasWebhookSecret: Boolean(webhookSecret),
    privateKey,
    publicKey,
    merchantId,
    environment,
    baseUrl,
    webhookSecret,
  };
}

export function getPublicPaymentConfig() {
  const cfg = getKushkiConfig();
  const payphoneToken = Boolean(process.env['PAYPHONE_TOKEN']?.trim());
  const payphoneStoreId = Boolean(process.env['PAYPHONE_STORE_ID']?.trim());
  const payphoneConfigured = payphoneToken && payphoneStoreId;
  return {
    kushkiConfigured: false,
    kushkiEnvironment: cfg.environment,
    kushkiPublicKeyConfigured: false,
    kushkiMerchantIdConfigured: false,
    payphoneConfigured,
    webhookConfigured: cfg.hasWebhookSecret,
    supportedMethods: [
      'payphone',
      'direct_bank_transfer',
      'cash_on_delivery',
    ],
  };
}

export function mapKushkiStatusToInternal(rawStatus: string): PaymentStatus {
  const normalized = rawStatus.trim().toLowerCase();
  if (
    normalized === 'approvedtransaction' ||
    normalized === 'approval' ||
    normalized === 'approved' ||
    normalized === '1'
  ) {
    return 'APPROVED';
  }
  if (
    normalized === 'declinedtransaction' ||
    normalized === 'declined' ||
    normalized === 'rejected'
  ) {
    return 'DECLINED';
  }
  if (normalized === 'cancelled' || normalized === 'canceled') {
    return 'CANCELLED';
  }
  if (normalized === 'expiredtransaction' || normalized === 'expired') {
    return 'EXPIRED';
  }
  if (normalized === 'refunded' || normalized === 'void') {
    return 'REFUNDED';
  }
  if (normalized === 'initializedtransaction' || normalized === 'pending') {
    return 'PENDING';
  }
  return 'PROCESSING';
}

export function translateKushkiFailureReason(
  code?: string | null,
  fallbackReason?: string | null
): string {
  const cleanCode = (code ?? '').trim();
  const map: Record<string, string> = {
    '021': 'Transacción rechazada: fondos insuficientes en la cuenta o tarjeta.',
    '022': 'Transacción rechazada: no fue posible verificar el código CVV.',
    '023': 'Transacción rechazada: tarjeta bloqueada por el banco emisor.',
    '005': 'Operación no autorizada por el banco emisor.',
    '014': 'Número de tarjeta inválido.',
    '051': 'Fondos insuficientes.',
    '054': 'Tarjeta expirada.',
  };
  if (cleanCode && map[cleanCode]) {
    return map[cleanCode];
  }
  return (
    fallbackReason?.trim() ||
    'La entidad financiera rechazó el pago. Verifica tus datos o intenta con otro método.'
  );
}

/**
 * Verifies Kushki Webhook HMAC-SHA256 signature using timingSafeEqual.
 * Supports Kushki X-Kushki-Signature (rawBody + X-Kushki-Id or rawBody) and X-BP-Signature.
 */
export function verifyKushkiWebhookSignature(params: {
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
  secretOverride?: string;
}): { valid: boolean; reason?: string } {
  const secret =
    params.secretOverride ?? process.env['WEBHOOK_SECRET']?.trim() ?? '';

  if (!secret) {
    return { valid: false, reason: 'WEBHOOK_SECRET no configurado en el servidor.' };
  }

  const getHeader = (name: string): string => {
    const v = params.headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] ?? '' : v ?? '';
  };

  const kushkiSig = getHeader('x-kushki-signature');
  const kushkiTimestamp = getHeader('x-kushki-id');
  const bpSig = getHeader('x-bp-signature');
  const providedSig = kushkiSig || bpSig;

  if (!providedSig) {
    return { valid: false, reason: 'Cabecera de firma del webhook ausente.' };
  }

  const candidates: string[] = [];
  if (kushkiTimestamp) {
    candidates.push(
      crypto
        .createHmac('sha256', secret)
        .update(params.rawBody + kushkiTimestamp)
        .digest('hex')
    );
    candidates.push(
      crypto
        .createHmac('sha256', secret)
        .update(`${kushkiTimestamp}.${params.rawBody}`)
        .digest('hex')
    );
  }
  candidates.push(
    crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex')
  );

  const normalizedProvided = providedSig.replace(/^sha256=/i, '').trim().toLowerCase();
  const providedBuf = Buffer.from(normalizedProvided);

  for (const candidate of candidates) {
    const candidateBuf = Buffer.from(candidate.toLowerCase());
    if (
      providedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(providedBuf, candidateBuf)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'Firma HMAC del webhook inválida.' };
}

export async function createKushkiWebcheckoutSession(params: {
  orderNumber: string;
  idempotencyKey: string;
  paymentMethods?: string[];
  appUrl: string;
}) {
  const cfg = getKushkiConfig();

  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  const order = orderRows[0];
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }

  if (order.paymentStatus === 'APPROVED') {
    throw new Error('CONFLICT:Este pedido ya registra un pago aprobado.');
  }

  // Idempotency check by key
  const existingByKey = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, params.idempotencyKey))
    .limit(1);

  if (existingByKey[0]) {
    return existingByKey[0];
  }

  // Prevent duplicate active Webcheckout session for the same order & amount
  const activeSessions = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'kushki_webcheckout'),
        eq(payments.status, 'PROCESSING')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);

  if (activeSessions[0] && activeSessions[0].kushkiCheckoutUrl) {
    return activeSessions[0];
  }

  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:Kushki Sandbox/Producción aún no tiene configuradas las credenciales KUSHKI_PRIVATE_KEY y KUSHKI_PUBLIC_KEY en el servidor.'
    );
  }

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1);

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const totalDollars = Number((order.totalCents / 100).toFixed(2));
  const redirectURL = `${params.appUrl.replace(/\/$/, '')}/?orden=${encodeURIComponent(order.orderNumber)}`;

  const payload = {
    kind: 'webcheckout',
    redirectURL,
    products: [
      ...items.map((i) => ({
        name: i.candleAroma
          ? `${i.productName} (${i.candleAroma}${i.candleColor ? ` · ${i.candleColor}` : ''})`
          : i.empanadaFilling
            ? `${i.productName} (${i.empanadaFilling})`
            : i.productName,
        description:
          i.customLabelRequested && i.customLabelText
            ? `Etiqueta: ${i.customLabelText}`
            : i.empanadaFinish || 'Lumina Velas Ecuador',
        quantity: i.quantity,
        unitPrice: Number((i.unitPriceCents / 100).toFixed(2)),
      })),
      ...(order.deliveryFeeCents > 0
        ? [
            {
              name: `Envío a domicilio (${order.deliverySector ?? 'Ciudad'})`,
              description: 'Servicio de entrega',
              quantity: 1,
              unitPrice: Number((order.deliveryFeeCents / 100).toFixed(2)),
            },
          ]
        : []),
    ],
    paymentConfig: {
      amount: {
        currency: 'USD',
        subtotalIva: 0,
        subtotalIva0: totalDollars,
        iva: 0,
      },
      paymentMethod:
        params.paymentMethods && params.paymentMethods.length > 0
          ? params.paymentMethods
          : ['credit-card', 'transfer', 'cash'],
    },
    contactDetail: {
      email: customer?.email ?? '',
      name: customer?.fullName ?? '',
    },
  };

  const resp = await fetch(`${cfg.baseUrl}/smartlink/v1/webcheckout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Private-Merchant-Id': cfg.privateKey,
    },
    body: JSON.stringify(payload),
  });

  const rawText = await resp.text();
  let parsed: {
    webcheckoutId?: string;
    webcheckoutUrl?: string;
    message?: string;
    code?: string;
  } = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // non-json response
  }

  if (!resp.ok || !parsed.webcheckoutUrl || !parsed.webcheckoutId) {
    console.error('Kushki Webcheckout error:', resp.status, rawText);
    throw new Error(
      `PROVIDER_ERROR:${parsed.message || 'No se pudo iniciar la sesión segura con Kushki.'}`
    );
  }

  const [paymentRow] = await db
    .insert(payments)
    .values({
      orderId: order.id,
      provider: 'kushki_webcheckout',
      paymentMethod: 'webcheckout',
      status: 'PROCESSING',
      amountCents: order.totalCents,
      currency: 'USD',
      idempotencyKey: params.idempotencyKey,
      kushkiSessionId: parsed.webcheckoutId,
      kushkiCheckoutUrl: parsed.webcheckoutUrl,
      providerPayload: rawText,
    })
    .returning();

  await db
    .update(orders)
    .set({ paymentStatus: 'PROCESSING', updatedAt: new Date() })
    .where(eq(orders.id, order.id));

  return paymentRow;
}

/**
 * Queries Kushki's authoritative Checkout Detail API when a customer returns from Webcheckout.
 * Never trusts URL parameters directly.
 */
export async function syncOrderWithKushkiCheckout(orderNumber: string) {
  const cfg = getKushkiConfig();
  if (!cfg.configured) return null;

  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  const order = orderRows[0];
  if (!order || order.paymentStatus === 'APPROVED') return null;

  const paymentRows = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'kushki_webcheckout')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);

  const payment = paymentRows[0];
  if (!payment || !payment.kushkiSessionId) return null;

  try {
    const resp = await fetch(
      `${cfg.baseUrl}/api/v1/checkout/detail/${encodeURIComponent(payment.kushkiSessionId)}`,
      {
        headers: {
          'Private-Merchant-Id': cfg.privateKey,
        },
      }
    );
    if (!resp.ok) return null;
    const raw = await resp.text();
    const detail = JSON.parse(raw) as {
      status?: string;
      ticketNumber?: string;
      transactionReference?: string;
      responseCode?: string;
      responseText?: string;
    };

    if (!detail.status) return null;

    const mapped = mapKushkiStatusToInternal(detail.status);
    if (mapped === payment.status) return null;

    return applyAuthoritativePaymentTransition({
      paymentId: payment.id,
      newStatus: mapped,
      referenceCode:
        detail.ticketNumber ||
        detail.transactionReference ||
        payment.kushkiSessionId,
      webhookEventId: `poll_${payment.kushkiSessionId}_${detail.status}`,
      providerStatus: detail.status,
      verifiedSignature: true,
      failureCode: detail.responseCode,
      failureReason: detail.responseText,
      rawPayload: raw,
      changedBy: 'kushki_status_sync',
    });
  } catch (err) {
    console.error('Error syncing Kushki checkout detail:', err);
    return null;
  }
}

/**
 * Direct Bank Transfer registration (Banco Pichincha / Banco Guayaquil / Deuna!) outside gateway.
 * Strictly keeps the order in PENDIENTE DE PAGO / PENDING until real bank reconciliation.
 */
export async function registerPendingDirectTransfer(params: {
  orderNumber: string;
  bankName: string;
  idempotencyKey: string;
  customerTransferRef?: string;
}) {
  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  const order = orderRows[0];
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }
  if (order.operationalStatus === 'CANCELADO') {
    throw new Error('CONFLICT:Este pedido fue cancelado y no admite nuevos pagos.');
  }
  if (order.paymentStatus === 'APPROVED') {
    throw new Error('CONFLICT:Este pedido ya fue pagado.');
  }

  const existingByKey = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, params.idempotencyKey))
    .limit(1);
  if (existingByKey[0]) return existingByKey[0];

  const cleanCustRef = params.customerTransferRef?.trim();
  const shortOrderCode = order.orderNumber.replace(/^[A-Z]+-/, '');
  const buildRef = () =>
    cleanCustRef
      ? `${cleanCustRef} (Ref ${shortOrderCode})`
      : `TRF-${shortOrderCode}-${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;

  const activePending = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'direct_bank_transfer'),
        eq(payments.status, 'PENDING')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);

  if (activePending[0]) {
    const current = activePending[0];
    const bankChanged = current.bankName !== params.bankName;
    const hasNewRef = Boolean(cleanCustRef);

    if (order.paymentStatus !== 'PENDING') {
      await db
        .update(orders)
        .set({ paymentStatus: 'PENDING', updatedAt: new Date() })
        .where(eq(orders.id, order.id));
    }

    if (!bankChanged && !hasNewRef) {
      return current;
    }

    const updatedRef = hasNewRef
      ? `${cleanCustRef} (Ref ${shortOrderCode})`
      : current.transferReference || buildRef();

    const [updatedPayment] = await db
      .update(payments)
      .set({
        bankName: params.bankName,
        transferReference: updatedRef,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, current.id))
      .returning();

    await db.insert(transactionReferences).values({
      paymentId: current.id,
      orderId: order.id,
      referenceCode: updatedRef,
      providerStatus: 'PENDING_BANK_RECONCILIATION_UPDATED',
      verifiedSignature: false,
      rawPayload: JSON.stringify({
        bankName: params.bankName,
        transferReference: updatedRef,
        customerReportedRef: cleanCustRef ?? null,
      }),
    });

    return updatedPayment;
  }

  const uniqueRef = buildRef();
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

  const [paymentRow] = await db
    .insert(payments)
    .values({
      orderId: order.id,
      provider: 'direct_bank_transfer',
      paymentMethod: 'transfer',
      status: 'PENDING',
      amountCents: order.totalCents,
      currency: 'USD',
      idempotencyKey: params.idempotencyKey,
      bankName: params.bankName,
      transferReference: uniqueRef,
      expiresAt,
    })
    .returning();

  if (order.paymentStatus !== 'PENDING') {
    await db
      .update(orders)
      .set({ paymentStatus: 'PENDING', updatedAt: new Date() })
      .where(eq(orders.id, order.id));
  }

  await db.insert(transactionReferences).values({
    paymentId: paymentRow.id,
    orderId: order.id,
    referenceCode: uniqueRef,
    providerStatus: 'PENDING_BANK_RECONCILIATION',
    verifiedSignature: false,
    rawPayload: JSON.stringify({
      bankName: params.bankName,
      transferReference: uniqueRef,
      customerReportedRef: cleanCustRef ?? null,
    }),
  });

  return paymentRow;
}

/**
 * Cash on pickup / Cash on delivery registration.
 * Strictly keeps order in PENDIENTE DE PAGO / PENDING until staff collects cash and confirms in Admin.
 */
export async function registerCashOnDelivery(params: {
  orderNumber: string;
  idempotencyKey: string;
}) {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }
  if (order.operationalStatus === 'CANCELADO') {
    throw new Error('CONFLICT:Este pedido fue cancelado y no admite nuevos pagos.');
  }
  if (order.paymentStatus === 'APPROVED') {
    throw new Error('CONFLICT:Este pedido ya fue pagado.');
  }

  const existingByKey = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, params.idempotencyKey))
    .limit(1);
  if (existingByKey[0]) return existingByKey[0];

  const activeCash = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'cash_on_delivery'),
        eq(payments.status, 'PENDING')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);
  if (activeCash[0]) {
    if (order.paymentStatus !== 'PENDING') {
      await db
        .update(orders)
        .set({ paymentStatus: 'PENDING', updatedAt: new Date() })
        .where(eq(orders.id, order.id));
    }
    return activeCash[0];
  }

  const cashRef = `EFECT-${order.orderNumber.replace(/^[A-Z]+-/, '')}`;
  const [paymentRow] = await db
    .insert(payments)
    .values({
      orderId: order.id,
      provider: 'cash_on_delivery',
      paymentMethod: 'cash',
      status: 'PENDING',
      amountCents: order.totalCents,
      currency: 'USD',
      idempotencyKey: params.idempotencyKey,
      transferReference: cashRef,
    })
    .returning();

  if (order.paymentStatus !== 'PENDING') {
    await db
      .update(orders)
      .set({ paymentStatus: 'PENDING', updatedAt: new Date() })
      .where(eq(orders.id, order.id));
  }

  return paymentRow;
}

/**
 * Kushki Cash In (Efectivo Ecuador) when KUSHKI_PRIVATE_KEY & KUSHKI_PUBLIC_KEY are configured.
 */
export async function createKushkiCashInOrder(params: {
  orderNumber: string;
  idempotencyKey: string;
  identification: string;
}) {
  const cfg = getKushkiConfig();
  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  const order = orderRows[0];
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }
  if (order.paymentStatus === 'APPROVED') {
    throw new Error('CONFLICT:Este pedido ya fue pagado.');
  }

  const existingByKey = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, params.idempotencyKey))
    .limit(1);
  if (existingByKey[0]) return existingByKey[0];

  const activeCash = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'kushki_cash_in'),
        eq(payments.status, 'PENDING')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);
  if (activeCash[0] && activeCash[0].cashPin) return activeCash[0];

  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:Cash In de Kushki requiere configurar KUSHKI_PRIVATE_KEY y KUSHKI_PUBLIC_KEY en el servidor.'
    );
  }

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1);

  const totalDollars = Number((order.totalCents / 100).toFixed(2));

  // Step 1: Request Cash In Token
  const tokenResp = await fetch(`${cfg.baseUrl}/cash/v1/tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Public-Merchant-Id': cfg.publicKey,
    },
    body: JSON.stringify({
      name: customer?.fullName ?? 'Cliente Lumina Velas',
      lastName: 'Ecuador',
      identification: params.identification.trim(),
      documentType: params.identification.trim().length === 13 ? 'RUC' : 'CC',
      email: customer?.email ?? '',
      totalAmount: totalDollars,
      currency: 'USD',
    }),
  });

  const tokenText = await tokenResp.text();
  let tokenJson: { token?: string; message?: string } = {};
  try {
    tokenJson = JSON.parse(tokenText);
  } catch {
    // ignore
  }

  if (!tokenResp.ok || !tokenJson.token) {
    throw new Error(
      `PROVIDER_ERROR:${tokenJson.message || 'No se pudo generar el token Cash In en Kushki.'}`
    );
  }

  // Step 2: Init Cash In Transaction
  const initResp = await fetch(`${cfg.baseUrl}/cash/v1/init`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Private-Merchant-Id': cfg.privateKey,
    },
    body: JSON.stringify({
      token: tokenJson.token,
      amount: {
        subtotalIva: 0,
        subtotalIva0: totalDollars,
        iva: 0,
        currency: 'USD',
      },
      metadata: {
        orderNumber: order.orderNumber,
      },
    }),
  });

  const initText = await initResp.text();
  let initJson: {
    pin?: string;
    ticketNumber?: string;
    approvedUrl?: string;
    message?: string;
  } = {};
  try {
    initJson = JSON.parse(initText);
  } catch {
    // ignore
  }

  if (!initResp.ok || !initJson.pin) {
    throw new Error(
      `PROVIDER_ERROR:${initJson.message || 'No se pudo inicializar el pago en efectivo con Kushki.'}`
    );
  }

  const [paymentRow] = await db
    .insert(payments)
    .values({
      orderId: order.id,
      provider: 'kushki_cash_in',
      paymentMethod: 'cash',
      status: 'PENDING',
      amountCents: order.totalCents,
      currency: 'USD',
      idempotencyKey: params.idempotencyKey,
      kushkiTicketNumber: initJson.ticketNumber ?? null,
      kushkiCheckoutUrl: initJson.approvedUrl ?? null,
      cashPin: initJson.pin,
      providerPayload: initText,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    })
    .returning();

  return paymentRow;
}

/**
 * Kushki Transfer In (Transferencias bancarias en línea Ecuador - Banco Pichincha, Guayaquil, etc.).
 */
export async function getKushkiTransferBanks() {
  const cfg = getKushkiConfig();
  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:Transfer In de Kushki requiere configurar KUSHKI_PRIVATE_KEY y KUSHKI_PUBLIC_KEY en el servidor.'
    );
  }
  const resp = await fetch(`${cfg.baseUrl}/transfer/v1/bankList`, {
    headers: {
      'Public-Merchant-Id': cfg.publicKey,
    },
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(
      'PROVIDER_ERROR:No se pudo consultar la lista de bancos habilitados en Kushki.'
    );
  }
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function createKushkiTransferInOrder(params: {
  orderNumber: string;
  idempotencyKey: string;
  bankId: string;
  identification: string;
  appUrl: string;
}) {
  const cfg = getKushkiConfig();
  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  const order = orderRows[0];
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }
  if (order.paymentStatus === 'APPROVED') {
    throw new Error('CONFLICT:Este pedido ya registra un pago aprobado.');
  }

  const existingByKey = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, params.idempotencyKey))
    .limit(1);
  if (existingByKey[0]) return existingByKey[0];

  const activeTransfer = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'kushki_transfer_in'),
        eq(payments.status, 'PROCESSING')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);
  if (activeTransfer[0] && activeTransfer[0].kushkiCheckoutUrl) {
    return activeTransfer[0];
  }

  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:Transfer In de Kushki requiere configurar KUSHKI_PRIVATE_KEY y KUSHKI_PUBLIC_KEY en el servidor.'
    );
  }

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1);

  const totalDollars = Number((order.totalCents / 100).toFixed(2));
  const callbackUrl = `${params.appUrl.replace(/\/$/, '')}/?orden=${encodeURIComponent(order.orderNumber)}`;

  // Step 1: Token
  const tokenResp = await fetch(`${cfg.baseUrl}/transfer/v1/tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Public-Merchant-Id': cfg.publicKey,
    },
    body: JSON.stringify({
      bankId: params.bankId,
      callbackUrl,
      userType: '0',
      documentType: params.identification.trim().length === 13 ? 'RUC' : 'CC',
      documentNumber: params.identification.trim(),
      paymentDesc: `Lumina Velas Pedido ${order.orderNumber}`,
      email: customer?.email ?? '',
      totalAmount: totalDollars,
      currency: 'USD',
    }),
  });

  const tokenText = await tokenResp.text();
  let tokenJson: { token?: string; message?: string } = {};
  try {
    tokenJson = JSON.parse(tokenText);
  } catch {
    // ignore
  }

  if (!tokenResp.ok || !tokenJson.token) {
    throw new Error(
      `PROVIDER_ERROR:${tokenJson.message || 'No se pudo generar el token Transfer In en Kushki.'}`
    );
  }

  // Step 2: Init
  const initResp = await fetch(`${cfg.baseUrl}/transfer/v1/init`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Private-Merchant-Id': cfg.privateKey,
    },
    body: JSON.stringify({
      token: tokenJson.token,
      amount: {
        subtotalIva: 0,
        subtotalIva0: totalDollars,
        iva: 0,
        currency: 'USD',
      },
      metadata: {
        orderNumber: order.orderNumber,
      },
    }),
  });

  const initText = await initResp.text();
  let initJson: {
    redirectUrl?: string;
    ticketNumber?: string;
    trazabilityCode?: string;
    message?: string;
  } = {};
  try {
    initJson = JSON.parse(initText);
  } catch {
    // ignore
  }

  if (!initResp.ok || !initJson.redirectUrl) {
    throw new Error(
      `PROVIDER_ERROR:${initJson.message || 'No se pudo inicializar Transfer In en Kushki.'}`
    );
  }

  const [paymentRow] = await db
    .insert(payments)
    .values({
      orderId: order.id,
      provider: 'kushki_transfer_in',
      paymentMethod: 'transfer',
      status: 'PROCESSING',
      amountCents: order.totalCents,
      currency: 'USD',
      idempotencyKey: params.idempotencyKey,
      kushkiSessionId: initJson.trazabilityCode ?? tokenJson.token,
      kushkiTicketNumber: initJson.ticketNumber ?? null,
      kushkiCheckoutUrl: initJson.redirectUrl,
      bankName: params.bankId,
      providerPayload: initText,
    })
    .returning();

  await db
    .update(orders)
    .set({ paymentStatus: 'PROCESSING', updatedAt: new Date() })
    .where(eq(orders.id, order.id));

  return paymentRow;
}

export async function applyAuthoritativePaymentTransition(params: {
  paymentId: number;
  newStatus: PaymentStatus;
  referenceCode: string;
  webhookEventId: string;
  providerStatus: string;
  verifiedSignature: boolean;
  failureCode?: string | null;
  failureReason?: string | null;
  rawPayload: string;
  changedBy: string;
}) {
  if (!params.verifiedSignature) {
    throw new Error('UNAUTHORIZED:Notificación sin firma verificada.');
  }

  // Replay / duplicate webhook check
  const existingEvents = await db
    .select()
    .from(transactionReferences)
    .where(eq(transactionReferences.webhookEventId, params.webhookEventId))
    .limit(1);

  if (existingEvents[0]) {
    return { duplicate: true, orderId: existingEvents[0].orderId };
  }

  const result = await db.transaction(async (tx) => {
    const paymentRows = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, params.paymentId))
      .limit(1);
    const payment = paymentRows[0];
    if (!payment) {
      throw new Error('NOT_FOUND:Pago no encontrado.');
    }

    const orderRows = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, payment.orderId))
      .limit(1);
    const order = orderRows[0];
    if (!order) {
      throw new Error('NOT_FOUND:Pedido asociado no encontrado.');
    }

    await tx.insert(transactionReferences).values({
      paymentId: payment.id,
      orderId: order.id,
      referenceCode: params.referenceCode,
      webhookEventId: params.webhookEventId,
      providerStatus: params.providerStatus,
      verifiedSignature: params.verifiedSignature,
      rawPayload: params.rawPayload,
    });

    // Guard against downgrading an already approved payment unless refund
    if (payment.status === 'APPROVED' && params.newStatus !== 'REFUNDED') {
      return { duplicate: false, ignored: true, order };
    }

    const translatedFailure =
      params.newStatus === 'DECLINED'
        ? translateKushkiFailureReason(params.failureCode, params.failureReason)
        : params.failureReason ?? null;

    await tx
      .update(payments)
      .set({
        status: params.newStatus,
        kushkiTicketNumber: params.referenceCode || payment.kushkiTicketNumber,
        failureCode: params.failureCode ?? payment.failureCode,
        failureReason: translatedFailure,
        providerPayload: params.rawPayload,
        paidAt: params.newStatus === 'APPROVED' ? new Date() : payment.paidAt,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id));

    const prevOpStatus = order.operationalStatus;
    const prevPayStatus = order.paymentStatus;

    let nextOpStatus = prevOpStatus;
    if (params.newStatus === 'APPROVED') {
      nextOpStatus = 'PAGADO';
    } else if (
      params.newStatus === 'DECLINED' ||
      params.newStatus === 'CANCELLED' ||
      params.newStatus === 'EXPIRED'
    ) {
      nextOpStatus = 'PENDIENTE DE PAGO';
    } else if (params.newStatus === 'REFUNDED') {
      nextOpStatus = 'CANCELADO';
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        paymentStatus: params.newStatus,
        operationalStatus: nextOpStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id))
      .returning();

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      previousOperationalStatus: prevOpStatus,
      newOperationalStatus: nextOpStatus,
      previousPaymentStatus: prevPayStatus,
      newPaymentStatus: params.newStatus,
      changedBy: params.changedBy,
      reason:
        translatedFailure ||
        `Notificación verificada (${params.providerStatus}) Ref: ${params.referenceCode}`,
    });

    return { duplicate: false, ignored: false, order: updatedOrder };
  });

  if (!result.duplicate && !result.ignored && result.order) {
    const [customer] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, result.order.customerId))
      .limit(1);
    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, result.order.id));
    const [settings] = await db.select().from(commercialSettings).limit(1);

    if (params.newStatus === 'APPROVED' || params.newStatus === 'DECLINED') {
      await dispatchOrderNotifications({
        orderId: result.order.id,
        orderNumber: result.order.orderNumber,
        eventType:
          params.newStatus === 'APPROVED'
            ? 'PAYMENT_APPROVED'
            : 'PAYMENT_DECLINED',
        customerName: customer?.fullName ?? 'Cliente',
        customerEmail: customer?.email ?? '',
        customerPhone: customer?.phone ?? '',
        businessWhatsapp: settings?.whatsappBusinessPhone ?? '593989953401',
        totalCents: result.order.totalCents,
        paymentStatus: result.order.paymentStatus,
        operationalStatus: result.order.operationalStatus,
        referenceCode: params.referenceCode,
        deliveryMode: result.order.deliveryMode,
        itemsSummary: items
          .map((i) => {
            const parts = [
              i.candleAroma,
              i.candleColor,
              i.customLabelRequested && i.customLabelText
                ? `Etiqueta: "${i.customLabelText}"`
                : null,
              i.empanadaFilling,
            ].filter(Boolean);
            return `${i.quantity}x ${i.productName}${parts.length ? ` (${parts.join(' · ')})` : ''}`;
          })
          .join(', '),
      });
    }
  }

  return result;
}
