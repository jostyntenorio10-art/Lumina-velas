import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orders, payments } from '../db/schema.ts';
import { applyAuthoritativePaymentTransition } from './kushkiService.ts';

export function getPayphoneConfig() {
  const token = process.env['PAYPHONE_TOKEN']?.trim() || '';
  const storeId = process.env['PAYPHONE_STORE_ID']?.trim() || '';
  const baseUrl = (
    process.env['PAYPHONE_API_URL']?.trim() ||
    'https://pay.payphonetodoesposible.com'
  ).replace(/\/$/, '');

  return {
    configured: Boolean(token && storeId),
    token,
    storeId,
    baseUrl,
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

  if (activeSession[0] && activeSession[0].kushkiCheckoutUrl) {
    return activeSession[0];
  }

  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:PayPhone Ecuador requiere configurar PAYPHONE_TOKEN y PAYPHONE_STORE_ID en Secrets del servidor.'
    );
  }

  const cleanOrderNum = order.orderNumber.replace(/[^A-Za-z0-9]/g, '');
  const clientTxId = `PP${cleanOrderNum.slice(-10)}${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`.slice(0, 15);

  const baseAppUrl = params.appUrl.replace(/\/$/, '');
  const responseUrl = `${baseAppUrl}/?orden=${encodeURIComponent(order.orderNumber)}&payphone=1`;
  const cancellationUrl = `${baseAppUrl}/?orden=${encodeURIComponent(order.orderNumber)}&payphone=cancelled`;

  const payload = {
    amount: order.totalCents,
    amountWithoutTax: order.totalCents,
    amountWithTax: 0,
    tax: 0,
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
      kushkiSessionId: clientTxId,
      kushkiTicketNumber: parsed.paymentId ? String(parsed.paymentId) : null,
      kushkiCheckoutUrl: checkoutUrl,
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
 */
export async function confirmPayphoneTransaction(params: {
  orderNumber: string;
  id: number;
  clientTransactionId: string;
}) {
  const cfg = getPayphoneConfig();
  if (!cfg.configured) {
    throw new Error(
      'CONFIG_MISSING:PayPhone Ecuador requiere PAYPHONE_TOKEN y PAYPHONE_STORE_ID en el servidor.'
    );
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber))
    .limit(1);
  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }

  const [payment] = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.orderId, order.id),
        eq(payments.provider, 'payphone'),
        eq(payments.kushkiSessionId, params.clientTransactionId)
      )
    )
    .limit(1);

  if (!payment) {
    throw new Error(
      'NOT_FOUND:Transacción de PayPhone no asociada a este pedido.'
    );
  }

  if (payment.status === 'APPROVED') {
    return { alreadyApproved: true, orderId: order.id };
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

  return applyAuthoritativePaymentTransition({
    paymentId: payment.id,
    newStatus,
    referenceCode: String(
      confirmJson.authorizationCode || confirmJson.transactionId || params.id
    ),
    webhookEventId: `payphone_confirm_${params.id}_${confirmJson.statusCode ?? newStatus}`,
    providerStatus: confirmJson.transactionStatus || String(confirmJson.statusCode ?? newStatus),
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
}
