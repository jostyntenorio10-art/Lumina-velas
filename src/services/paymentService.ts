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

export type PaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'APPROVED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export function getPublicPaymentConfig() {
  const payphoneToken = Boolean(process.env['PAYPHONE_TOKEN']?.trim());
  const payphoneBoxToken = Boolean(process.env['PAYPHONE_BOX_TOKEN']?.trim());
  const payphoneStoreId = Boolean(process.env['PAYPHONE_STORE_ID']?.trim());
  const payphoneConfigured = payphoneToken && payphoneStoreId;
  const payphoneBoxConfigured = (payphoneBoxToken || payphoneToken) && payphoneStoreId;
  return {
    payphoneConfigured,
    payphoneBoxConfigured,
    supportedMethods: [
      'payphone',
      'direct_bank_transfer',
      'cash_on_delivery',
    ],
  };
}

export function translateCardFailureReason(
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
 * Direct Bank Transfer registration (Banco Pichincha / Banco Guayaquil / Deuna!).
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
    throw new Error('UNAUTHORIZED:Notificación sin verificación del servidor.');
  }

  // Replay / duplicate event check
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
        ? translateCardFailureReason(params.failureCode, params.failureReason)
        : params.failureReason ?? null;

    await tx
      .update(payments)
      .set({
        status: params.newStatus,
        providerTicketNumber: params.referenceCode || payment.providerTicketNumber,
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
        `Confirmación verificada (${params.providerStatus}) Ref: ${params.referenceCode}`,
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
