import { sql, relations } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name'),
  role: text('role').notNull().default('customer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  email: text('email').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    categoryId: integer('category_id')
      .references(() => categories.id)
      .notNull(),
    kicker: text('kicker').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull(),
    priceCents: integer('price_cents').notNull(),
    image: text('image').notNull(),
    imageAlt: text('image_alt').notNull(),
    requiresEmpanadaFilling: boolean('requires_empanada_filling')
      .notNull()
      .default(false),
    requiresCandleCustomization: boolean('requires_candle_customization')
      .notNull()
      .default(true),
    hasMorochoOptions: boolean('has_morocho_options').notNull().default(false),
    isAvailable: boolean('is_available').notNull().default(true),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [check('products_price_positive', sql`${table.priceCents} > 0`)]
);

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const addresses = pgTable('addresses', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id)
    .notNull(),
  streetAddress: text('street_address').notNull(),
  sector: text('sector').notNull(),
  referenceNote: text('reference_note'),
  city: text('city').notNull().default('Quito'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const commercialSettings = pgTable('commercial_settings', {
  id: serial('id').primaryKey(),
  storeName: text('store_name').notNull().default('Lumina Velas'),
  storeAddress: text('store_address')
    .notNull()
    .default('Av. Pedro Vicente Maldonado y puente de Guajalo'),
  pickupInstructions: text('pickup_instructions')
    .notNull()
    .default(
      'Presenta tu número de pedido al retirar en taller. Tiempo estimado para pedidos personalizados: coordinamos fecha por WhatsApp.'
    ),
  whatsappBusinessPhone: text('whatsapp_business_phone')
    .notNull()
    .default('593989953401'),
  taxRatePercent: integer('tax_rate_percent').notNull().default(0),
  adminPasswordHash: text('admin_password_hash'),
  adminClaimed: boolean('admin_claimed').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const deliverySettings = pgTable(
  'delivery_settings',
  {
    id: serial('id').primaryKey(),
    sectorName: text('sector_name').notNull().unique(),
    feeCents: integer('fee_cents').notNull(),
    freeThresholdCents: integer('free_threshold_cents'),
    estimatedMinutes: integer('estimated_minutes').notNull().default(35),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [check('delivery_fee_non_negative', sql`${table.feeCents} >= 0`)]
);

export const bankAccounts = pgTable('bank_accounts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  bankName: text('bank_name').notNull(),
  channelLabel: text('channel_label').notNull(),
  accountType: text('account_type').notNull(),
  accountNumber: text('account_number').notNull(),
  holderName: text('holder_name').notNull(),
  holderId: text('holder_id').notNull(),
  accentHex: text('accent_hex').notNull().default('#FFDD00'),
  badgeText: text('badge_text').notNull().default('BANCO'),
  instructions: text('instructions').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    addressId: integer('address_id').references(() => addresses.id),
    deliveryMode: text('delivery_mode').notNull(),
    deliverySector: text('delivery_sector'),
    operationalStatus: text('operational_status')
      .notNull()
      .default('PENDIENTE DE PAGO'),
    paymentStatus: text('payment_status').notNull().default('PENDING'),
    subtotalCents: integer('subtotal_cents').notNull(),
    deliveryFeeCents: integer('delivery_fee_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    orderNotes: text('order_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'orders_delivery_mode_valid',
      sql`${table.deliveryMode} IN ('retiro', 'domicilio')`
    ),
    check(
      'orders_operational_status_valid',
      sql`${table.operationalStatus} IN ('PENDIENTE DE PAGO', 'PAGADO', 'PREPARANDO', 'LISTO PARA RETIRAR', 'EN CAMINO', 'ENTREGADO', 'CANCELADO')`
    ),
    check(
      'orders_payment_status_valid',
      sql`${table.paymentStatus} IN ('PENDING', 'PROCESSING', 'APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'REFUNDED')`
    ),
    check(
      'orders_financial_consistency',
      sql`(${table.operationalStatus} IN ('PENDIENTE DE PAGO', 'CANCELADO')) OR (${table.paymentStatus} = 'APPROVED')`
    ),
    check(
      'orders_amounts_valid',
      sql`${table.subtotalCents} > 0 AND ${table.deliveryFeeCents} >= 0 AND ${table.totalCents} = ${table.subtotalCents} + ${table.deliveryFeeCents}`
    ),
  ]
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id)
      .notNull(),
    productName: text('product_name').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotalCents: integer('line_total_cents').notNull(),
    candleAroma: text('candle_aroma'),
    candleColor: text('candle_color'),
    customLabelRequested: boolean('custom_label_requested'),
    customLabelText: text('custom_label_text'),
    customLabelStyle: text('custom_label_style'),
    empanadaFilling: text('empanada_filling'),
    empanadaFinish: text('empanada_finish'),
    morochoTemp: text('morocho_temp'),
    morochoRaisins: boolean('morocho_raisins'),
    itemNotes: text('item_notes'),
  },
  (table) => [
    check('order_items_qty_positive', sql`${table.quantity} > 0`),
    check(
      'order_items_line_total_valid',
      sql`${table.lineTotalCents} = ${table.unitPriceCents} * ${table.quantity}`
    ),
  ]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    provider: text('provider').notNull(),
    paymentMethod: text('payment_method').notNull(),
    status: text('status').notNull().default('PENDING'),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    providerSessionId: text('kushki_session_id'),
    providerTicketNumber: text('kushki_ticket_number'),
    providerCheckoutUrl: text('kushki_checkout_url'),
    bankName: text('bank_name'),
    transferReference: text('transfer_reference'),
    cashPin: text('cash_pin'),
    failureCode: text('failure_code'),
    failureReason: text('failure_reason'),
    providerPayload: text('provider_payload'),
    paidAt: timestamp('paid_at'),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'payments_status_valid',
      sql`${table.status} IN ('PENDING', 'PROCESSING', 'APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'REFUNDED')`
    ),
    check('payments_amount_positive', sql`${table.amountCents} > 0`),
  ]
);

export const transactionReferences = pgTable('transaction_references', {
  id: serial('id').primaryKey(),
  paymentId: integer('payment_id')
    .references(() => payments.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  referenceCode: text('reference_code').notNull(),
  webhookEventId: text('webhook_event_id').unique(),
  providerStatus: text('provider_status').notNull(),
  verifiedSignature: boolean('verified_signature').notNull().default(false),
  rawPayload: text('raw_payload'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderStatusHistory = pgTable('order_status_history', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  previousOperationalStatus: text('previous_operational_status'),
  newOperationalStatus: text('new_operational_status').notNull(),
  previousPaymentStatus: text('previous_payment_status'),
  newPaymentStatus: text('new_payment_status').notNull(),
  changedBy: text('changed_by').notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationLogs = pgTable('notification_logs', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  channel: text('channel').notNull(),
  eventType: text('event_type').notNull(),
  recipient: text('recipient').notNull(),
  deliveryStatus: text('delivery_status').notNull(),
  messageBody: text('message_body').notNull(),
  providerResponse: text('provider_response'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  addresses: many(addresses),
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  address: one(addresses, {
    fields: [orders.addressId],
    references: [addresses.id],
  }),
  items: many(orderItems),
  payments: many(payments),
  history: many(orderStatusHistory),
  notifications: many(notificationLogs),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
  references: many(transactionReferences),
}));
