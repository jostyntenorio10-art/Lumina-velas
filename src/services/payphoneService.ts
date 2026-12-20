import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { commercialSettings, customers, orders, payments } from '../db/schema.ts';
import { applyAuthoritativePaymentTransition } from './paymentService.ts';

export function getPayphoneConfig() {
  const token = process.env['PAYPHONE_TOKEN']?.trim() || '';
  const boxToken = process.env['PAYPHONE_BOX_TOKEN']?.trim() || token;
  const storeId = process.env['PAYPHONE_STORE_ID']?.trim() || '';
  const rawBaseUrl = (
    process.env['PAYPHONE_API_URL']?.trim() ||
    'https://pay.payphonetodoesposible.com'
  )
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
  const baseUrl = /^https:\/\//i.test(rawBaseUrl)
    ? rawBaseUrl
    : 'https://pay.payphonetodoesposible.com';

  return {
    configured: Boolean(token && storeId),
    boxConfigured: Boolean(boxToken && storeId),
    token,
    boxToken,
    storeId,
    baseUrl,
  };
}

export function normalizeEcuadorPhoneForPayphone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) {
    throw new Error('VALIDATION:El pedido no tiene un número telefónico válido para PayPhone.');
  }
  if (digits.startsWith('593') && digits.length >= 11) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length >= 9) {
    return `+593${digits.slice(1)}`;
  }
  if (rawPhone.trim().startsWith('+') && digits.length >= 8) {
    return `+${digits}`;
  }
  return `+593${digits}`;
}

export function parseAndValidateIdentification(raw: string): {
  documentId: string;
  identificationType: 1 | 2 | 3;
} {
  const cleaned = raw.replace(/[\s-]/g, '').trim().toUpperCase();
  if (/^\d{10}$/.test(cleaned)) {
    return { documentId: cleaned, identificationType: 1 };
  }
  if (/^\d{13}$/.test(cleaned)) {
    return { documentId: cleaned, identificationType: 2 };
  }
  if (/^[A-Z0-9]{5,20}$/.test(cleaned)) {
    return { documentId: cleaned, identificationType: 3 };
  }
  throw new Error(
    'VALIDATION:Ingresa una cédula (10 dígitos), RUC (13 dígitos) o pasaporte válido.'
  );
}

function computePayphoneAmounts(totalCents: number, taxRatePercent: number) {
  const rate = Number.isFinite(taxRatePercent) && taxRatePercent > 0 ? taxRatePercent : 0;
  if (rate <= 0) {
    return {
      amount: totalCents,
      amountWithoutTax: totalCents,
      amountWithTax: 0,
      tax: 0,
    };
  }
  const amountWithTax = Math.round(totalCents / (1 + rate / 100));
  const tax = totalCents - amountWithTax;
  return {
    amount: totalCents,
    amountWithoutTax: 0,
    amountWithTax,
    tax,
  };
}

function buildClientTransactionId(orderNumber: string): string {
  const cleanOrderNum = orderNumber.replace(/[^A-Za-z0-9]/g, '');
  return `PP${cleanOrderNum.slice(-9)}${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`.slice(0, 15);
}

/**
 * Prepares server-authoritative configuration for PayPhone's embedded
 * Cajita de Pagos (PPaymentButtonBox v1.1) so customers can enter card
 * details directly inside the storefront without touching our servers.
 */
export async function createPayphoneBoxSession(params: {
  orderNumber: string;
  idempotencyKey: string;
  documentId: string;
  appUrl: string;
}) {
  const cfg = getPayphoneConfig();
  if (!cfg.boxConfigured) {
    throw new Error(
      'CONFIG_MISSING:PayPhone Cajita de Pagos requiere configurar PAYPHONE_TOKEN (o PAYPHONE_BOX_TOKEN) y PAYPHONE_STORE_ID en Secrets del servidor.'
    );
  }

  const parsedDoc = parseAndValidateIdentification(params.documentId);

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }
  if (order.operationalStatus === 'CANCELADO') {
    throw new Error('CONFLICT:Este pedido fue cancelado y no admite pagos.');
  }
  if (order.paymentStatus === 'APPROVED') {
    throw new Error('CONFLICT:Este pedido ya registra un pago aprobado.');
  }

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1);
  if (!customer || !customer.email || !customer.phone) {
    throw new Error(
      'VALIDATION:El pedido no tiene correo o teléfono del cliente registrados.'
    );
  }

  const [settings] = await db
    .select({ taxRatePercent: commercialSettings.taxRatePercent })
    .from(commercialSettings)
    .limit(1);
  const taxRatePercent = settings?.taxRatePercent ?? 0;
  const amounts = computePayphoneAmounts(order.totalCents, taxRatePercent);
  const phoneNumber = normalizeEcuadorPhoneForPayphone(customer.phone);
  const baseAppUrl = params.appUrl.replace(/\/$/, '');
  const responseUrl = `${baseAppUrl}/?payphone=box`;

  const existingByKey = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, params.idempotencyKey))
    .limit(1);

  let paymentRow = existingByKey[0];

  if (!paymentRow) {
    const activeSession = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, order.id),
          eq(payments.provider, 'payphone'),
          eq(payments.status, 'PROCESSING')
        )
      )
      .orderBy(desc(payments.createdAt))
      .limit(1);

    if (activeSession[0] && activeSession[0].providerSessionId) {
      paymentRow = activeSession[0];
    }
  }

  if (!paymentRow || !paymentRow.providerSessionId) {
    const clientTxId = buildClientTransactionId(order.orderNumber);
    const [inserted] = await db
      .insert(payments)
      .values({
        orderId: order.id,
        provider: 'payphone',
        paymentMethod: 'card',
        status: 'PROCESSING',
        amountCents: order.totalCents,
        currency: 'USD',
        idempotencyKey: params.idempotencyKey,
        providerSessionId: clientTxId,
        providerPayload: JSON.stringify({
          mode: 'payphone_payment_box_v1.1',
          identificationType: parsedDoc.identificationType,
        }),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      })
      .returning();
    paymentRow = inserted;

    await db
      .update(orders)
      .set({ paymentStatus: 'PROCESSING', updatedAt: new Date() })
      .where(eq(orders.id, order.id));
  }

  return {
    paymentId: paymentRow.id,
    orderNumber: order.orderNumber,
    token: cfg.boxToken,
    storeId: cfg.storeId,
    clientTransactionId: paymentRow.providerSessionId!,
    amount: amounts.amount,
    amountWithoutTax: amounts.amountWithoutTax,
    amountWithTax: amounts.amountWithTax,
    tax: amounts.tax,
    service: 0,
    tip: 0,
    currency: 'USD' as const,
    reference: `Lumina Velas ${order.orderNumber}`.slice(0, 100),
    email: customer.email.trim(),
    phoneNumber,
    documentId: parsedDoc.documentId,
    identificationType: parsedDoc.identificationType,
    timeZone: -5,
    lang: 'es' as const,
    defaultMethod: 'card' as const,
    responseUrl,
  };
}

export async function createPayphoneSession(params: {
  orderNumber: string;
  idempotencyKey: string;
  appUrl: string;
}) {
  const cfg = getPayphoneConfig();

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }
  if (order.operationalStatus === 'CANCELADO') {
    throw new Error('CONFLICT:Este pedido fue cancelado y no admite pagos.');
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

  const activeSession = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'payphone'),
        eq(payments.status, 'PROCESSING')
      )
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);

  if (activeSession[0] && activeSession[0].providerCheckoutUrl) {
    return activeSession[0];
  }

  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:PayPhone Ecuador requiere configurar PAYPHONE_TOKEN y PAYPHONE_STORE_ID en Secrets del servidor.'
    );
  }

  const [settings] = await db
    .select({ taxRatePercent: commercialSettings.taxRatePercent })
    .from(commercialSettings)
    .limit(1);
  const amounts = computePayphoneAmounts(
    order.totalCents,
    settings?.taxRatePercent ?? 0
  );

  const clientTxId = buildClientTransactionId(order.orderNumber);

  const baseAppUrl = params.appUrl.replace(/\/$/, '');
  const responseUrl = `${baseAppUrl}/?orden=${encodeURIComponent(order.orderNumber)}&payphone=1`;
  const cancellationUrl = `${baseAppUrl}/?orden=${encodeURIComponent(order.orderNumber)}&payphone=cancelled`;

  const payload = {
    amount: amounts.amount,
    amountWithoutTax: amounts.amountWithoutTax,
    amountWithTax: amounts.amountWithTax,
    tax: amounts.tax,
    service: 0,
    tip: 0,
    currency: 'USD',
    reference: `Lumina Velas Pedido ${order.orderNumber}`,
    clientTransactionId: clientTxId,
    storeId: cfg.storeId,
    responseUrl,
    cancellationUrl,
  };

  const resp = await fetch(`${cfg.baseUrl}/api/button/Prepare`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.token}`,
    },
    body: JSON.stringify(payload),
  });

  const rawText = await resp.text();
  let parsed: {
    paymentId?: string | number;
    payWithPayPhone?: string;
    payWithCard?: string;
    message?: string;
  } = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // non-json response
  }

  const checkoutUrl = parsed.payWithCard || parsed.payWithPayPhone;
  if (!resp.ok || !checkoutUrl) {
    console.error('PayPhone Prepare error:', resp.status, rawText);
    throw new Error(
      `PROVIDER_ERROR:${parsed.message || 'No se pudo inicializar el botón de pagos PayPhone Ecuador.'}`
    );
  }

  const [paymentRow] = await db
    .insert(payments)
    .values({
      orderId: order.id,
      provider: 'payphone',
      paymentMethod: 'card',
      status: 'PROCESSING',
      amountCents: order.totalCents,
      currency: 'USD',
      idempotencyKey: params.idempotencyKey,
      providerSessionId: clientTxId,
      providerTicketNumber: parsed.paymentId ? String(parsed.paymentId) : null,
      providerCheckoutUrl: checkoutUrl,
      providerPayload: rawText,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    })
    .returning();

  await db
    .update(orders)
    .set({ paymentStatus: 'PROCESSING', updatedAt: new Date() })
    .where(eq(orders.id, order.id));

  return paymentRow;
}

/**
 * Authoritative server-to-server PayPhone V2/Confirm verification.
 * Never trusts redirect query parameters without calling PayPhone Confirm API.
 * Supports lookup by clientTransactionId alone (standard Cajita de Pagos redirect).
 */
export async function confirmPayphoneTransaction(params: {
  orderNumber?: string;
  id: number;
  clientTransactionId: string;
}) {
  const cfg = getPayphoneConfig();
  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:PayPhone Ecuador requiere PAYPHONE_TOKEN y PAYPHONE_STORE_ID en el servidor.'
    );
  }

  let order: typeof orders.$inferSelect | undefined;
  let payment: typeof payments.$inferSelect | undefined;

  if (params.orderNumber) {
    const [foundOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, params.orderNumber))
      .limit(1);
    if (!foundOrder) {
      throw new Error('NOT_FOUND:Pedido no encontrado.');
    }
    order = foundOrder;

    const [foundPayment] = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, foundOrder.id),
          eq(payments.provider, 'payphone'),
          eq(payments.providerSessionId, params.clientTransactionId)
        )
      )
      .limit(1);
    payment = foundPayment;
  } else {
    const [foundPayment] = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.provider, 'payphone'),
          eq(payments.providerSessionId, params.clientTransactionId)
        )
      )
      .orderBy(desc(payments.createdAt))
      .limit(1);
    payment = foundPayment;

    if (payment) {
      const [foundOrder] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, payment.orderId))
        .limit(1);
      order = foundOrder;
    }
  }

  if (!payment || !order) {
    throw new Error(
      'NOT_FOUND:Transacción de PayPhone no asociada a este pedido.'
    );
  }

  if (payment.status === 'APPROVED') {
    return {
      alreadyApproved: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
    };
  }

  const resp = await fetch(`${cfg.baseUrl}/api/button/V2/Confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.token}`,
    },
    body: JSON.stringify({
      id: params.id,
      clientTxId: params.clientTransactionId,
    }),
  });

  const rawText = await resp.text();
  let confirmJson: {
    statusCode?: number;
    transactionStatus?: string;
    authorizationCode?: string;
    transactionId?: number | string;
    amount?: number;
    clientTransactionId?: string;
    message?: string;
  } = {};
  try {
    confirmJson = JSON.parse(rawText);
  } catch {
    // ignore
  }

  if (!resp.ok) {
    throw new Error(
      `PROVIDER_ERROR:${confirmJson.message || 'No se pudo verificar la transacción con PayPhone.'}`
    );
  }

  if (
    typeof confirmJson.amount === 'number' &&
    confirmJson.amount !== payment.amountCents
  ) {
    throw new Error(
      'VALIDATION:El monto confirmado por PayPhone no coincide con el total del pedido.'
    );
  }

  const statusText = (confirmJson.transactionStatus ?? '').trim().toLowerCase();
  const isApproved =
    confirmJson.statusCode === 3 || statusText === 'approved';
  const isCancelled =
    confirmJson.statusCode === 2 ||
    statusText === 'canceled' ||
    statusText === 'cancelled';

  const newStatus = isApproved
    ? 'APPROVED'
    : isCancelled
      ? 'CANCELLED'
      : 'DECLINED';

  const outcome = await applyAuthoritativePaymentTransition({
    paymentId: payment.id,
    newStatus,
    referenceCode: String(
      confirmJson.authorizationCode || confirmJson.transactionId || params.id
    ),
    webhookEventId: `payphone_confirm_${params.id}_${confirmJson.statusCode ?? newStatus}`,
    providerStatus:
      confirmJson.transactionStatus || String(confirmJson.statusCode ?? newStatus),
    verifiedSignature: true,
    failureCode: isApproved ? null : String(confirmJson.statusCode ?? 'PP_DECLINED'),
    failureReason: isApproved
      ? null
      : confirmJson.message ||
        (isCancelled
          ? 'Pago cancelado en PayPhone por el usuario.'
          : 'Transacción rechazada por PayPhone o la entidad emisora.'),
    rawPayload: rawText,
    changedBy: 'payphone_v2_confirm',
  });

  return {
    ...outcome,
    orderNumber: order.orderNumber,
  };
}
