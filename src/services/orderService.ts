import crypto from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  addresses,
  commercialSettings,
  customers,
  deliverySettings,
  orderItems,
  orderStatusHistory,
  orders,
  payments,
  products,
} from '../db/schema.ts';
import { ensureSeeded, hasCandleSchemaColumns } from '../db/seed.ts';
import { MAX_ITEM_QUANTITY, MIN_ORDER_QUANTITY } from '../data/menu.ts';
import { dispatchOrderNotifications } from './notificationService.ts';

export interface OrderItemInput {
  slug: string;
  quantity: number;
  candleAroma?: string;
  candleColor?: string;
  customLabelRequested?: boolean;
  customLabelText?: string;
  customLabelStyle?: string;
  empanadaFilling?: string;
  empanadaFinish?: string;
  morochoTemp?: string;
  morochoRaisins?: boolean;
  itemNotes?: string;
}

export interface CreateOrderInput {
  items: OrderItemInput[];
  deliveryMode: 'retiro' | 'domicilio';
  deliverySector?: string;
  customer: {
    fullName: string;
    email: string;
    phone: string;
  };
  address?: {
    streetAddress: string;
    sector: string;
    referenceNote?: string;
    city?: string;
  };
  orderNotes?: string;
}

const VALID_LABEL_STYLES = new Set([
  'Vinil en el envase',
  'Tarjeta colgante',
  'Sello en caja',
]);

export function generateOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `LUM-${yy}${mm}${dd}-${rand}`;
}

export async function calculateOrderQuote(params: {
  items: OrderItemInput[];
  deliveryMode: 'retiro' | 'domicilio';
  deliverySector?: string;
}) {
  await ensureSeeded();

  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new Error('VALIDATION:Debes incluir al menos una vela en tu pedido.');
  }

  const hasCandleCols = await hasCandleSchemaColumns();
  const slugs = Array.from(new Set(params.items.map((i) => i.slug)));
  const dbProducts = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      priceCents: products.priceCents,
      isAvailable: products.isAvailable,
      ...(hasCandleCols
        ? { requiresCandleCustomization: products.requiresCandleCustomization }
        : {}),
    })
    .from(products)
    .where(inArray(products.slug, slugs));

  const productBySlug = new Map(dbProducts.map((p) => [p.slug, p]));
  let subtotalCents = 0;

  const resolvedItems = params.items.map((item) => {
    const prod = productBySlug.get(item.slug);
    if (!prod) {
      throw new Error(`VALIDATION:El producto "${item.slug}" no existe.`);
    }
    if (!prod.isAvailable) {
      throw new Error(
        `VALIDATION:El producto "${prod.name}" no está disponible en este momento.`
      );
    }

    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QUANTITY) {
      throw new Error(
        `VALIDATION:Cantidad inválida para "${prod.name}" (debe ser entre 1 y ${MAX_ITEM_QUANTITY}).`
      );
    }

    let candleAroma: string | null = null;
    let candleColor: string | null = null;
    let customLabelRequested = false;
    let customLabelText: string | null = null;
    let customLabelStyle: string | null = null;

    const requiresCandle =
      (prod as { requiresCandleCustomization?: boolean })
        .requiresCandleCustomization ?? true;

    if (requiresCandle) {
      const aroma = item.candleAroma?.trim().slice(0, 80) || '';
      if (aroma.length < 2 || aroma.toLowerCase() === 'otro') {
        throw new Error(
          `VALIDATION:Elige o escribe el aroma que deseas para "${prod.name}".`
        );
      }
      const color =
        item.candleColor?.trim().slice(0, 80) || 'Original de la Foto';
      if (color.length < 2 || color.toLowerCase() === 'otro') {
        throw new Error(
          `VALIDATION:Elige o escribe el color de cera que deseas para "${prod.name}".`
        );
      }

      candleAroma = aroma;
      candleColor = color;
      customLabelRequested = Boolean(item.customLabelRequested);

      if (customLabelRequested) {
        const labelTxt = item.customLabelText?.trim().slice(0, 120) || '';
        if (labelTxt.length < 2) {
          throw new Error(
            `VALIDATION:Escribe el texto o nombre para la etiqueta personalizada de "${prod.name}".`
          );
        }
        customLabelText = labelTxt;
        const style = item.customLabelStyle?.trim() || 'Vinil en el envase';
        customLabelStyle = VALID_LABEL_STYLES.has(style)
          ? style
          : 'Vinil en el envase';
      }
    }

    const lineTotalCents = prod.priceCents * qty;
    subtotalCents += lineTotalCents;

    return {
      productId: prod.id,
      slug: prod.slug,
      productName: prod.name,
      unitPriceCents: prod.priceCents,
      quantity: qty,
      lineTotalCents,
      candleAroma,
      candleColor,
      customLabelRequested,
      customLabelText,
      customLabelStyle,
      empanadaFilling: item.empanadaFilling ?? null,
      empanadaFinish: item.empanadaFinish ?? null,
      morochoTemp: item.morochoTemp ?? null,
      morochoRaisins:
        typeof item.morochoRaisins === 'boolean' ? item.morochoRaisins : null,
      itemNotes: item.itemNotes?.trim().slice(0, 240) || null,
    };
  });

  let deliveryFeeCents = 0;
  let resolvedSector: string | null = null;
  let estimatedMinutes = 15;

  if (params.deliveryMode === 'domicilio') {
    const sectorName = params.deliverySector?.trim();
    if (!sectorName) {
      throw new Error(
        'VALIDATION:Selecciona un sector de entrega para calcular el costo de envío.'
      );
    }
    const sectors = await db
      .select()
      .from(deliverySettings)
      .where(
        and(
          eq(deliverySettings.sectorName, sectorName),
          eq(deliverySettings.isActive, true)
        )
      )
      .limit(1);

    const sector = sectors[0];
    if (!sector) {
      throw new Error(
        `VALIDATION:El sector "${sectorName}" no tiene cobertura activa de entrega.`
      );
    }
    resolvedSector = sector.sectorName;
    estimatedMinutes = sector.estimatedMinutes;
    const freeAt = sector.freeThresholdCents;
    deliveryFeeCents =
      freeAt !== null && subtotalCents >= freeAt ? 0 : sector.feeCents;
  }

  const totalQuantity = resolvedItems.reduce((sum, i) => sum + i.quantity, 0);

  return {
    items: resolvedItems,
    totalQuantity,
    minOrderQuantity: MIN_ORDER_QUANTITY,
    meetsMinimumQuantity: totalQuantity >= MIN_ORDER_QUANTITY,
    subtotalCents,
    deliveryFeeCents,
    totalCents: subtotalCents + deliveryFeeCents,
    deliverySector: resolvedSector,
    estimatedMinutes,
  };
}

export async function createPendingOrder(input: CreateOrderInput) {
  await ensureSeeded();

  const fullName = input.customer?.fullName?.trim() ?? '';
  const email = input.customer?.email?.trim().toLowerCase() ?? '';
  const phone = input.customer?.phone?.replace(/\s+/g, '').trim() ?? '';

  if (fullName.length < 3) {
    throw new Error('VALIDATION:Ingresa tu nombre y apellido completos.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('VALIDATION:Ingresa un correo electrónico válido.');
  }
  if (phone.length < 9 || phone.length > 16) {
    throw new Error('VALIDATION:Ingresa un número telefónico ecuatoriano válido.');
  }
  if (input.deliveryMode !== 'retiro' && input.deliveryMode !== 'domicilio') {
    throw new Error('VALIDATION:Modalidad de entrega inválida.');
  }
  if (input.deliveryMode === 'domicilio') {
    if (!input.address?.streetAddress || input.address.streetAddress.trim().length < 6) {
      throw new Error('VALIDATION:Ingresa la dirección exacta de entrega.');
    }
  }

  const sectorToUse =
    input.deliveryMode === 'domicilio'
      ? input.deliverySector || input.address?.sector
      : undefined;

  const quote = await calculateOrderQuote({
    items: input.items,
    deliveryMode: input.deliveryMode,
    deliverySector: sectorToUse,
  });

  if (quote.totalQuantity < MIN_ORDER_QUANTITY) {
    throw new Error(
      `VALIDATION:El pedido mínimo es de ${MIN_ORDER_QUANTITY} velas en total (puedes combinar modelos, aromas y colores). Actualmente tienes ${quote.totalQuantity}.`
    );
  }

  const orderNumber = generateOrderNumber();

  const created = await db.transaction(async (tx) => {
    const [customerRow] = await tx
      .insert(customers)
      .values({
        fullName,
        email,
        phone,
      })
      .returning();

    let addressId: number | null = null;
    if (input.deliveryMode === 'domicilio' && input.address) {
      const [addrRow] = await tx
        .insert(addresses)
        .values({
          customerId: customerRow.id,
          streetAddress: input.address.streetAddress.trim(),
          sector: quote.deliverySector ?? input.address.sector.trim(),
          referenceNote: input.address.referenceNote?.trim() || null,
          city: input.address.city?.trim() || 'Guayaquil',
        })
        .returning();
      addressId = addrRow.id;
    }

    const [orderRow] = await tx
      .insert(orders)
      .values({
        orderNumber,
        customerId: customerRow.id,
        addressId,
        deliveryMode: input.deliveryMode,
        deliverySector: quote.deliverySector,
        operationalStatus: 'PENDIENTE DE PAGO',
        paymentStatus: 'PENDING',
        subtotalCents: quote.subtotalCents,
        deliveryFeeCents: quote.deliveryFeeCents,
        totalCents: quote.totalCents,
        orderNotes: input.orderNotes?.trim().slice(0, 500) || null,
      })
      .returning();

    const hasCandleCols = await hasCandleSchemaColumns();
    await tx.insert(orderItems).values(
      quote.items.map((item) => {
        const baseItem = {
          orderId: orderRow.id,
          productId: item.productId,
          productName: item.productName,
          unitPriceCents: item.unitPriceCents,
          quantity: item.quantity,
          lineTotalCents: item.lineTotalCents,
          empanadaFilling: item.empanadaFilling,
          empanadaFinish: item.empanadaFinish,
          morochoTemp: item.morochoTemp,
          morochoRaisins: item.morochoRaisins,
          itemNotes: item.itemNotes,
        };
        if (hasCandleCols) {
          return {
            ...baseItem,
            candleAroma: item.candleAroma,
            candleColor: item.candleColor,
            customLabelRequested: item.customLabelRequested,
            customLabelText: item.customLabelText,
            customLabelStyle: item.customLabelStyle,
          };
        }
        const candleSummary = [
          item.candleAroma ? `Aroma: ${item.candleAroma}` : null,
          item.candleColor ? `Color: ${item.candleColor}` : null,
          item.customLabelRequested && item.customLabelText
            ? `Etiqueta (${item.customLabelStyle || 'Vinil'}): "${item.customLabelText}"`
            : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          ...baseItem,
          empanadaFilling: candleSummary || baseItem.empanadaFilling,
        };
      })
    );

    await tx.insert(orderStatusHistory).values({
      orderId: orderRow.id,
      previousOperationalStatus: null,
      newOperationalStatus: 'PENDIENTE DE PAGO',
      previousPaymentStatus: null,
      newPaymentStatus: 'PENDING',
      changedBy: 'system',
      reason: 'Pedido creado por el cliente desde el checkout.',
    });

    return { orderRow, customerRow };
  });

  const [settings] = await db.select().from(commercialSettings).limit(1);
  const itemsSummary = quote.items
    .map((i) => {
      const parts = [
        i.candleAroma ? `Aroma: ${i.candleAroma}` : null,
        i.candleColor ? `Color: ${i.candleColor}` : null,
        i.customLabelRequested && i.customLabelText
          ? `Etiqueta: "${i.customLabelText}"`
          : null,
      ].filter(Boolean);
      return `${i.quantity}x ${i.productName}${parts.length > 0 ? ` (${parts.join(' · ')})` : ''}`;
    })
    .join(', ');

  await dispatchOrderNotifications({
    orderId: created.orderRow.id,
    orderNumber: created.orderRow.orderNumber,
    eventType: 'ORDER_RECEIVED',
    customerName: created.customerRow.fullName,
    customerEmail: created.customerRow.email,
    customerPhone: created.customerRow.phone,
    businessWhatsapp: settings?.whatsappBusinessPhone ?? '593989953401',
    totalCents: created.orderRow.totalCents,
    paymentStatus: created.orderRow.paymentStatus,
    operationalStatus: created.orderRow.operationalStatus,
    deliveryMode: created.orderRow.deliveryMode,
    itemsSummary,
  });

  return getOrderReceiptByNumber(created.orderRow.orderNumber);
}

export async function getOrderReceiptByNumber(orderNumber: string) {
  await ensureSeeded();

  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber.trim()))
    .limit(1);

  const order = orderRows[0];
  if (!order) return null;

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1);

  const address = order.addressId
    ? (
        await db
          .select()
          .from(addresses)
          .where(eq(addresses.id, order.addressId))
          .limit(1)
      )[0] ?? null
    : null;

  const hasCandleCols = await hasCandleSchemaColumns();
  const rawItems = await db
    .select({
      id: orderItems.id,
      orderId: orderItems.orderId,
      productId: orderItems.productId,
      productName: orderItems.productName,
      unitPriceCents: orderItems.unitPriceCents,
      quantity: orderItems.quantity,
      lineTotalCents: orderItems.lineTotalCents,
      empanadaFilling: orderItems.empanadaFilling,
      empanadaFinish: orderItems.empanadaFinish,
      morochoTemp: orderItems.morochoTemp,
      morochoRaisins: orderItems.morochoRaisins,
      itemNotes: orderItems.itemNotes,
      ...(hasCandleCols
        ? {
            candleAroma: orderItems.candleAroma,
            candleColor: orderItems.candleColor,
            customLabelRequested: orderItems.customLabelRequested,
            customLabelText: orderItems.customLabelText,
            customLabelStyle: orderItems.customLabelStyle,
          }
        : {}),
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const items = rawItems.map((it) => ({
    ...it,
    candleAroma: (it as { candleAroma?: string | null }).candleAroma ?? null,
    candleColor: (it as { candleColor?: string | null }).candleColor ?? null,
    customLabelRequested:
      (it as { customLabelRequested?: boolean | null }).customLabelRequested ??
      null,
    customLabelText:
      (it as { customLabelText?: string | null }).customLabelText ?? null,
    customLabelStyle:
      (it as { customLabelStyle?: string | null }).customLabelStyle ?? null,
  }));

  const paymentAttempts = await db
    .select({
      id: payments.id,
      provider: payments.provider,
      paymentMethod: payments.paymentMethod,
      status: payments.status,
      amountCents: payments.amountCents,
      currency: payments.currency,
      providerSessionId: payments.providerSessionId,
      providerTicketNumber: payments.providerTicketNumber,
      providerCheckoutUrl: payments.providerCheckoutUrl,
      bankName: payments.bankName,
      transferReference: payments.transferReference,
      cashPin: payments.cashPin,
      failureCode: payments.failureCode,
      failureReason: payments.failureReason,
      paidAt: payments.paidAt,
      expiresAt: payments.expiresAt,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(eq(payments.orderId, order.id))
    .orderBy(desc(payments.createdAt));

  const [settings] = await db.select().from(commercialSettings).limit(1);

  const latestPayment = paymentAttempts[0] ?? null;
  const approvedPayment =
    paymentAttempts.find((p) => p.status === 'APPROVED') ?? null;

  return {
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      deliveryMode: order.deliveryMode,
      deliverySector: order.deliverySector,
      operationalStatus: order.operationalStatus,
      paymentStatus: order.paymentStatus,
      isPaid: order.paymentStatus === 'APPROVED',
      subtotalCents: order.subtotalCents,
      deliveryFeeCents: order.deliveryFeeCents,
      totalCents: order.totalCents,
      orderNotes: order.orderNotes,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    },
    customer: customer
      ? {
          fullName: customer.fullName,
          email: customer.email,
          phone: customer.phone,
        }
      : null,
    address: address
      ? {
          streetAddress: address.streetAddress,
          sector: address.sector,
          referenceNote: address.referenceNote,
          city: address.city,
        }
      : null,
    items,
    latestPayment,
    approvedPayment,
    paymentAttempts,
    storePickup: {
      storeName: settings?.storeName ?? 'Lumina Velas',
      storeAddress:
        settings?.storeAddress ??
        'Av. Pedro Vicente Maldonado y puente de Guajalo',
      pickupInstructions:
        settings?.pickupInstructions ??
        'Presenta tu número de pedido al retirar en taller.',
      whatsappBusinessPhone: settings?.whatsappBusinessPhone ?? '593989953401',
    },
  };
}

export async function cancelCustomerOrder(params: {
  orderNumber: string;
  reason?: string;
}) {
  await ensureSeeded();

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber.trim()))
    .limit(1);

  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }

  if (order.operationalStatus === 'CANCELADO') {
    throw new Error('CONFLICT:Este pedido ya fue cancelado anteriormente.');
  }

  if (
    order.operationalStatus !== 'PENDIENTE DE PAGO' &&
    order.operationalStatus !== 'PAGADO'
  ) {
    throw new Error(
      `CONFLICT:El pedido ya está en estado "${order.operationalStatus}" y no puede cancelarse en línea. Contáctanos por WhatsApp.`
    );
  }

  const nextPaymentStatus =
    order.paymentStatus === 'APPROVED' ? 'APPROVED' : 'CANCELLED';

  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({
        operationalStatus: 'CANCELADO',
        paymentStatus: nextPaymentStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    await tx
      .update(payments)
      .set({
        status: 'CANCELLED',
        failureReason: params.reason?.trim() || 'Pedido cancelado por el cliente',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(payments.orderId, order.id),
          inArray(payments.status, ['PENDING', 'PROCESSING'])
        )
      );

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      previousOperationalStatus: order.operationalStatus,
      newOperationalStatus: 'CANCELADO',
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: nextPaymentStatus,
      changedBy: 'customer',
      reason: params.reason?.trim() || 'Cancelado por el cliente',
    });
  });

  return getOrderReceiptByNumber(order.orderNumber);
}

export async function updateCustomerOrderBeforePayment(params: {
  orderNumber: string;
  orderNotes?: string;
  customerPhone?: string;
  deliveryMode?: 'retiro' | 'domicilio';
  deliverySector?: string;
  address?: {
    streetAddress: string;
    sector: string;
    referenceNote?: string;
    city?: string;
  };
}) {
  await ensureSeeded();

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, params.orderNumber.trim()))
    .limit(1);

  if (!order) {
    throw new Error('NOT_FOUND:Pedido no encontrado.');
  }

  if (
    order.operationalStatus !== 'PENDIENTE DE PAGO' ||
    order.paymentStatus === 'APPROVED'
  ) {
    throw new Error(
      'CONFLICT:Solo se pueden modificar pedidos que aún están pendientes de pago.'
    );
  }

  let nextDeliveryMode = order.deliveryMode as 'retiro' | 'domicilio';
  let nextDeliverySector = order.deliverySector;
  let nextDeliveryFeeCents = order.deliveryFeeCents;
  let nextTotalCents = order.totalCents;
  let nextAddressId = order.addressId;

  if (params.deliveryMode === 'retiro') {
    nextDeliveryMode = 'retiro';
    nextDeliverySector = null;
    nextDeliveryFeeCents = 0;
    nextTotalCents = order.subtotalCents;
  } else if (params.deliveryMode === 'domicilio') {
    const sectorName =
      params.deliverySector?.trim() ||
      params.address?.sector?.trim() ||
      order.deliverySector ||
      '';
    if (!sectorName) {
      throw new Error('VALIDATION:Selecciona un sector de entrega válido.');
    }
    const [sector] = await db
      .select()
      .from(deliverySettings)
      .where(
        and(
          eq(deliverySettings.sectorName, sectorName),
          eq(deliverySettings.isActive, true)
        )
      )
      .limit(1);
    if (!sector) {
      throw new Error(
        `VALIDATION:El sector "${sectorName}" no tiene cobertura activa.`
      );
    }

    if (
      params.address?.streetAddress &&
      params.address.streetAddress.trim().length >= 6
    ) {
      const [addrRow] = await db
        .insert(addresses)
        .values({
          customerId: order.customerId,
          streetAddress: params.address.streetAddress.trim(),
          sector: sector.sectorName,
          referenceNote: params.address.referenceNote?.trim() || null,
          city: params.address.city?.trim() || 'Guayaquil',
        })
        .returning();
      nextAddressId = addrRow.id;
    } else if (!order.addressId) {
      throw new Error(
        'VALIDATION:Ingresa la dirección exacta para entrega a domicilio.'
      );
    }

    nextDeliveryMode = 'domicilio';
    nextDeliverySector = sector.sectorName;
    const freeAt = sector.freeThresholdCents;
    nextDeliveryFeeCents =
      freeAt !== null && order.subtotalCents >= freeAt ? 0 : sector.feeCents;
    nextTotalCents = order.subtotalCents + nextDeliveryFeeCents;
  }

  await db.transaction(async (tx) => {
    if (params.customerPhone !== undefined) {
      const cleanPhone = params.customerPhone.replace(/\s+/g, '').trim();
      if (cleanPhone.length < 9 || cleanPhone.length > 16) {
        throw new Error(
          'VALIDATION:Ingresa un número telefónico ecuatoriano válido.'
        );
      }
      await tx
        .update(customers)
        .set({ phone: cleanPhone })
        .where(eq(customers.id, order.customerId));
    }

    await tx
      .update(orders)
      .set({
        deliveryMode: nextDeliveryMode,
        deliverySector: nextDeliverySector,
        deliveryFeeCents: nextDeliveryFeeCents,
        totalCents: nextTotalCents,
        addressId: nextAddressId,
        orderNotes:
          params.orderNotes !== undefined
            ? params.orderNotes.trim().slice(0, 500) || null
            : order.orderNotes,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    if (nextTotalCents !== order.totalCents) {
      await tx
        .update(payments)
        .set({
          amountCents: nextTotalCents,
          updatedAt: new Date(),
        })
        .where(
          and(eq(payments.orderId, order.id), eq(payments.status, 'PENDING'))
        );
    }
  });

  return getOrderReceiptByNumber(order.orderNumber);
}

