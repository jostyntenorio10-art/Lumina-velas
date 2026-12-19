import { db } from '../db/index.ts';
import { notificationLogs } from '../db/schema.ts';

export type NotificationEventType =
  | 'ORDER_RECEIVED'
  | 'PAYMENT_APPROVED'
  | 'PAYMENT_DECLINED'
  | 'ORDER_PREPARING'
  | 'ORDER_READY_FOR_PICKUP'
  | 'ORDER_ON_THE_WAY'
  | 'ORDER_DELIVERED';

interface DispatchNotificationInput {
  orderId: number;
  orderNumber: string;
  eventType: NotificationEventType;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  businessWhatsapp: string;
  totalCents: number;
  paymentStatus: string;
  operationalStatus: string;
  referenceCode?: string | null;
  deliveryMode: string;
  itemsSummary: string;
}

function buildMessages(input: DispatchNotificationInput): {
  subject: string;
  text: string;
  whatsappText: string;
} {
  const totalStr = `$${(input.totalCents / 100).toFixed(2)}`;
  const refPart = input.referenceCode ? ` · Ref: ${input.referenceCode}` : '';

  const eventLabelMap: Record<NotificationEventType, string> = {
    ORDER_RECEIVED: 'Pedido recibido (pendiente de pago)',
    PAYMENT_APPROVED: 'Pago aprobado y confirmado',
    PAYMENT_DECLINED: 'Pago rechazado por la entidad financiera',
    ORDER_PREPARING: 'Tus velas están en elaboración',
    ORDER_READY_FOR_PICKUP: 'Tu pedido está listo para retirar en taller',
    ORDER_ON_THE_WAY: 'Tu pedido va en camino',
    ORDER_DELIVERED: 'Pedido entregado',
  };

  const title = eventLabelMap[input.eventType];
  const text = [
    `Lumina Velas — ${title}`,
    `Pedido: ${input.orderNumber}`,
    `Cliente: ${input.customerName}`,
    `Estado del pago: ${input.paymentStatus}${refPart}`,
    `Estado operativo: ${input.operationalStatus}`,
    `Modalidad: ${input.deliveryMode === 'domicilio' ? 'Entrega a domicilio' : 'Retiro en taller'}`,
    `Detalle: ${input.itemsSummary}`,
    `Total: ${totalStr}`,
  ].join('\n');

  const whatsappText = [
    `*LUMINA VELAS — ${title.toUpperCase()}*`,
    `Pedido: *${input.orderNumber}*`,
    `Cliente: ${input.customerName} (${input.customerPhone})`,
    `Pago: *${input.paymentStatus}*${refPart}`,
    `Estado: ${input.operationalStatus}`,
    `Detalle: ${input.itemsSummary}`,
    `Total: *${totalStr}*`,
  ].join('\n');

  return {
    subject: `Lumina Velas · ${title} (${input.orderNumber})`,
    text,
    whatsappText,
  };
}

export async function dispatchOrderNotifications(
  input: DispatchNotificationInput
): Promise<void> {
  const { subject, text, whatsappText } = buildMessages(input);

  // 1. WhatsApp Cloud API (if configured)
  const waToken = process.env['WHATSAPP_CLOUD_API_TOKEN']?.trim();
  const waPhoneId = process.env['WHATSAPP_PHONE_NUMBER_ID']?.trim();
  let waStatus: 'sent' | 'failed' | 'skipped_no_credentials' =
    'skipped_no_credentials';
  let waResponse =
    'WHATSAPP_CLOUD_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID no configurados; enlace directo wa.me generado para envío manual.';

  if (waToken && waPhoneId) {
    try {
      const resp = await fetch(
        `https://graph.facebook.com/v20.0/${waPhoneId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: input.businessWhatsapp,
            type: 'text',
            text: { body: whatsappText },
          }),
        }
      );
      const bodyText = await resp.text();
      if (resp.ok) {
        waStatus = 'sent';
        waResponse = bodyText.slice(0, 400);
      } else {
        waStatus = 'failed';
        waResponse = `HTTP ${resp.status}: ${bodyText.slice(0, 400)}`;
      }
    } catch (err) {
      waStatus = 'failed';
      waResponse = err instanceof Error ? err.message : 'Error de red WhatsApp';
    }
  }

  await db.insert(notificationLogs).values({
    orderId: input.orderId,
    channel: 'whatsapp',
    eventType: input.eventType,
    recipient: input.businessWhatsapp,
    deliveryStatus: waStatus,
    messageBody: whatsappText,
    providerResponse: waResponse,
  });

  // 2. Email Log (honest reporting: never claims 'sent' without real SMTP provider)
  const emailConfigured = Boolean(
    process.env['SMTP_HOST']?.trim() &&
      process.env['SMTP_USER']?.trim() &&
      process.env['SMTP_PASS']?.trim()
  );

  await db.insert(notificationLogs).values({
    orderId: input.orderId,
    channel: 'email',
    eventType: input.eventType,
    recipient: input.customerEmail,
    deliveryStatus: emailConfigured ? 'prepared' : 'skipped_no_credentials',
    messageBody: `${subject}\n\n${text}`,
    providerResponse: emailConfigured
      ? 'Correo preparado para despacho SMTP.'
      : 'SMTP_HOST/SMTP_USER/SMTP_PASS no configurados; notificación registrada en consola.',
  });
}
