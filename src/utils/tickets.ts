import { WHATSAPP_BUSINESS_PHONE } from '../data/menu';
import { CartItem, OrderReceiptResponse } from '../types';

export function formatUSD(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function formatCentsUSD(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function formatEcuadorDateTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function buildWhatsAppUrl(
  message: string,
  phone: string = WHATSAPP_BUSINESS_PHONE
): string {
  const cleanPhone = phone.replace(/[^\d]/g, '') || WHATSAPP_BUSINESS_PHONE;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

export function formatOrderItemCustomization(item: {
  candleAroma?: string | null;
  candleColor?: string | null;
  customLabelRequested?: boolean | null;
  customLabelText?: string | null;
  customLabelStyle?: string | null;
  empanadaFilling?: string | null;
  empanadaFinish?: string | null;
  morochoTemp?: string | null;
  morochoRaisins?: boolean | null;
  itemNotes?: string | null;
}): string[] {
  const details: string[] = [];
  if (item.candleAroma) details.push(`Aroma: ${item.candleAroma}`);
  if (item.candleColor) details.push(`Color: ${item.candleColor}`);
  if (item.customLabelRequested && item.customLabelText) {
    details.push(
      `Etiqueta (${item.customLabelStyle || 'Vinil'}): "${item.customLabelText}"`
    );
  }
  if (item.empanadaFilling) details.push(`Detalle: ${item.empanadaFilling}`);
  if (item.empanadaFinish) details.push(item.empanadaFinish);
  if (item.morochoTemp) details.push(item.morochoTemp);
  if (typeof item.morochoRaisins === 'boolean') {
    details.push(item.morochoRaisins ? 'Con extra' : 'Estándar');
  }
  if (item.itemNotes) details.push(item.itemNotes);
  return details;
}

export function buildWhatsAppOrderSummaryFromReceipt(
  receipt: OrderReceiptResponse
): string {
  const { order, customer, address, items, latestPayment, approvedPayment } =
    receipt;
  const activePayment = approvedPayment ?? latestPayment;
  const storeName = receipt.storePickup?.storeName || 'Lumina Velas';

  const statusText = order.isPaid
    ? 'PAGADO (Confirmación bancaria aprobada)'
    : `PENDIENTE DE PAGO (${order.paymentStatus})`;

  const lines: string[] = [
    `*${storeName.toUpperCase()} — PEDIDO ${order.orderNumber}*`,
    `Estado de pago: *${statusText}*`,
    `Estado operativo: ${order.operationalStatus}`,
    `Fecha: ${formatEcuadorDateTime(order.createdAt)}`,
    ``,
    `*Cliente*`,
    `• Nombre: ${customer?.fullName ?? 'Cliente'}`,
    `• Correo: ${customer?.email ?? '-'}`,
    `• Teléfono: ${customer?.phone ?? '-'}`,
    `• Entrega: ${
      order.deliveryMode === 'domicilio'
        ? `Domicilio — ${address?.streetAddress ?? ''} (${address?.sector ?? order.deliverySector ?? ''})`
        : `Retiro en taller (${receipt.storePickup.storeAddress})`
    }`,
  ];

  if (order.orderNotes) {
    lines.push(`• Observaciones: ${order.orderNotes}`);
  }

  lines.push(``, `*Velas Seleccionadas*`);
  items.forEach((item, idx) => {
    const details = formatOrderItemCustomization(item);
    const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
    lines.push(
      `${idx + 1}. ${item.quantity}x ${item.productName}${suffix} — ${formatCentsUSD(item.lineTotalCents)}`
    );
  });

  lines.push(
    ``,
    `*Resumen Económico*`,
    `• Subtotal: ${formatCentsUSD(order.subtotalCents)}`,
    `• Envío: ${order.deliveryFeeCents > 0 ? formatCentsUSD(order.deliveryFeeCents) : 'Gratis / Retiro'}`,
    `• *TOTAL: ${formatCentsUSD(order.totalCents)}*`
  );

  if (activePayment) {
    const ref =
      activePayment.providerTicketNumber ||
      activePayment.transferReference ||
      activePayment.cashPin ||
      activePayment.providerSessionId ||
      'Sin referencia';
    lines.push(
      ``,
      `*Referencia de Pago*`,
      `• Canal: ${activePayment.provider} (${activePayment.paymentMethod})`,
      `• Referencia: ${ref}`,
      `• Estado proveedor: ${activePayment.status}`
    );
  }

  return lines.join('\n');
}

const CART_STORAGE_KEY = 'lumina_velas_cart_draft_v1';
const RECENT_ORDERS_KEY = 'albacora_recent_order_numbers_v2';

export function loadStoredCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredCart(items: CartItem[]): void {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRecentOrderNumbers(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveRecentOrderNumber(orderNumber: string): string[] {
  const existing = loadRecentOrderNumbers().filter((n) => n !== orderNumber);
  const updated = [orderNumber, ...existing].slice(0, 12);
  try {
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}
