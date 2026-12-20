var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/app.ts
import express from "express";
import { sql as sql3 } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  addresses: () => addresses,
  admins: () => admins,
  bankAccounts: () => bankAccounts,
  categories: () => categories,
  categoriesRelations: () => categoriesRelations,
  commercialSettings: () => commercialSettings,
  customers: () => customers,
  customersRelations: () => customersRelations,
  deliverySettings: () => deliverySettings,
  notificationLogs: () => notificationLogs,
  orderItems: () => orderItems,
  orderItemsRelations: () => orderItemsRelations,
  orderStatusHistory: () => orderStatusHistory,
  orders: () => orders,
  ordersRelations: () => ordersRelations,
  payments: () => payments,
  paymentsRelations: () => paymentsRelations,
  products: () => products,
  productsRelations: () => productsRelations,
  transactionReferences: () => transactionReferences,
  users: () => users
});
import { sql, relations } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  serial,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  fullName: text("full_name"),
  role: text("role").notNull().default("customer"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var admins = pgTable("admins", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  email: text("email").notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  sortOrder: integer("sort_order").notNull().default(0)
});
var products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    categoryId: integer("category_id").references(() => categories.id).notNull(),
    kicker: text("kicker").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    priceCents: integer("price_cents").notNull(),
    image: text("image").notNull(),
    imageAlt: text("image_alt").notNull(),
    requiresEmpanadaFilling: boolean("requires_empanada_filling").notNull().default(false),
    requiresCandleCustomization: boolean("requires_candle_customization").notNull().default(true),
    hasMorochoOptions: boolean("has_morocho_options").notNull().default(false),
    isAvailable: boolean("is_available").notNull().default(true),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [check("products_price_positive", sql`${table.priceCents} > 0`)]
);
var customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var addresses = pgTable("addresses", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  streetAddress: text("street_address").notNull(),
  sector: text("sector").notNull(),
  referenceNote: text("reference_note"),
  city: text("city").notNull().default("Quito"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var commercialSettings = pgTable("commercial_settings", {
  id: serial("id").primaryKey(),
  storeName: text("store_name").notNull().default("Lumina Velas"),
  storeAddress: text("store_address").notNull().default("Av. Pedro Vicente Maldonado y puente de Guajalo"),
  pickupInstructions: text("pickup_instructions").notNull().default(
    "Presenta tu n\xFAmero de pedido al retirar en taller. Tiempo estimado para pedidos personalizados: coordinamos fecha por WhatsApp."
  ),
  whatsappBusinessPhone: text("whatsapp_business_phone").notNull().default("593989953401"),
  taxRatePercent: integer("tax_rate_percent").notNull().default(0),
  adminPasswordHash: text("admin_password_hash"),
  adminClaimed: boolean("admin_claimed").notNull().default(false),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var deliverySettings = pgTable(
  "delivery_settings",
  {
    id: serial("id").primaryKey(),
    sectorName: text("sector_name").notNull().unique(),
    feeCents: integer("fee_cents").notNull(),
    freeThresholdCents: integer("free_threshold_cents"),
    estimatedMinutes: integer("estimated_minutes").notNull().default(35),
    isActive: boolean("is_active").notNull().default(true)
  },
  (table) => [check("delivery_fee_non_negative", sql`${table.feeCents} >= 0`)]
);
var bankAccounts = pgTable("bank_accounts", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  bankName: text("bank_name").notNull(),
  channelLabel: text("channel_label").notNull(),
  accountType: text("account_type").notNull(),
  accountNumber: text("account_number").notNull(),
  holderName: text("holder_name").notNull(),
  holderId: text("holder_id").notNull(),
  accentHex: text("accent_hex").notNull().default("#FFDD00"),
  badgeText: text("badge_text").notNull().default("BANCO"),
  instructions: text("instructions").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNumber: text("order_number").notNull().unique(),
    customerId: integer("customer_id").references(() => customers.id).notNull(),
    addressId: integer("address_id").references(() => addresses.id),
    deliveryMode: text("delivery_mode").notNull(),
    deliverySector: text("delivery_sector"),
    operationalStatus: text("operational_status").notNull().default("PENDIENTE DE PAGO"),
    paymentStatus: text("payment_status").notNull().default("PENDING"),
    subtotalCents: integer("subtotal_cents").notNull(),
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    orderNotes: text("order_notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    check(
      "orders_delivery_mode_valid",
      sql`${table.deliveryMode} IN ('retiro', 'domicilio')`
    ),
    check(
      "orders_operational_status_valid",
      sql`${table.operationalStatus} IN ('PENDIENTE DE PAGO', 'PAGADO', 'PREPARANDO', 'LISTO PARA RETIRAR', 'EN CAMINO', 'ENTREGADO', 'CANCELADO')`
    ),
    check(
      "orders_payment_status_valid",
      sql`${table.paymentStatus} IN ('PENDING', 'PROCESSING', 'APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'REFUNDED')`
    ),
    check(
      "orders_financial_consistency",
      sql`(${table.operationalStatus} IN ('PENDIENTE DE PAGO', 'CANCELADO')) OR (${table.paymentStatus} = 'APPROVED')`
    ),
    check(
      "orders_amounts_valid",
      sql`${table.subtotalCents} > 0 AND ${table.deliveryFeeCents} >= 0 AND ${table.totalCents} = ${table.subtotalCents} + ${table.deliveryFeeCents}`
    )
  ]
);
var orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }).notNull(),
    productId: integer("product_id").references(() => products.id).notNull(),
    productName: text("product_name").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").notNull(),
    lineTotalCents: integer("line_total_cents").notNull(),
    candleAroma: text("candle_aroma"),
    candleColor: text("candle_color"),
    customLabelRequested: boolean("custom_label_requested"),
    customLabelText: text("custom_label_text"),
    customLabelStyle: text("custom_label_style"),
    empanadaFilling: text("empanada_filling"),
    empanadaFinish: text("empanada_finish"),
    morochoTemp: text("morocho_temp"),
    morochoRaisins: boolean("morocho_raisins"),
    itemNotes: text("item_notes")
  },
  (table) => [
    check("order_items_qty_positive", sql`${table.quantity} > 0`),
    check(
      "order_items_line_total_valid",
      sql`${table.lineTotalCents} = ${table.unitPriceCents} * ${table.quantity}`
    )
  ]
);
var payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }).notNull(),
    provider: text("provider").notNull(),
    paymentMethod: text("payment_method").notNull(),
    status: text("status").notNull().default("PENDING"),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    providerSessionId: text("kushki_session_id"),
    providerTicketNumber: text("kushki_ticket_number"),
    providerCheckoutUrl: text("kushki_checkout_url"),
    bankName: text("bank_name"),
    transferReference: text("transfer_reference"),
    cashPin: text("cash_pin"),
    failureCode: text("failure_code"),
    failureReason: text("failure_reason"),
    providerPayload: text("provider_payload"),
    paidAt: timestamp("paid_at"),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    check(
      "payments_status_valid",
      sql`${table.status} IN ('PENDING', 'PROCESSING', 'APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'REFUNDED')`
    ),
    check("payments_amount_positive", sql`${table.amountCents} > 0`)
  ]
);
var transactionReferences = pgTable("transaction_references", {
  id: serial("id").primaryKey(),
  paymentId: integer("payment_id").references(() => payments.id, { onDelete: "cascade" }).notNull(),
  orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }).notNull(),
  referenceCode: text("reference_code").notNull(),
  webhookEventId: text("webhook_event_id").unique(),
  providerStatus: text("provider_status").notNull(),
  verifiedSignature: boolean("verified_signature").notNull().default(false),
  rawPayload: text("raw_payload"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var orderStatusHistory = pgTable("order_status_history", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }).notNull(),
  previousOperationalStatus: text("previous_operational_status"),
  newOperationalStatus: text("new_operational_status").notNull(),
  previousPaymentStatus: text("previous_payment_status"),
  newPaymentStatus: text("new_payment_status").notNull(),
  changedBy: text("changed_by").notNull(),
  reason: text("reason"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var notificationLogs = pgTable("notification_logs", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }).notNull(),
  channel: text("channel").notNull(),
  eventType: text("event_type").notNull(),
  recipient: text("recipient").notNull(),
  deliveryStatus: text("delivery_status").notNull(),
  messageBody: text("message_body").notNull(),
  providerResponse: text("provider_response"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products)
}));
var productsRelations = relations(products, ({ one }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id]
  })
}));
var customersRelations = relations(customers, ({ many }) => ({
  addresses: many(addresses),
  orders: many(orders)
}));
var ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id]
  }),
  address: one(addresses, {
    fields: [orders.addressId],
    references: [addresses.id]
  }),
  items: many(orderItems),
  payments: many(payments),
  history: many(orderStatusHistory),
  notifications: many(notificationLogs)
}));
var orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id]
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id]
  })
}));
var paymentsRelations = relations(payments, ({ one, many }) => ({
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id]
  }),
  references: many(transactionReferences)
}));

// src/db/index.ts
function getConnectionUrlInfo() {
  const keys = [
    "POSTGRES_URL",
    "DATABASE_URL",
    "SUPABASE_DB_URL",
    "POSTGRES_PRISMA_URL",
    "STORAGE_POSTGRES_URL",
    "STORAGE_DATABASE_URL",
    "POSTGRES_URL_NON_POOLING"
  ];
  for (const key of keys) {
    const trimmed = process.env[key]?.trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return { url: trimmed, source: key };
    }
  }
  return { url: void 0, source: null };
}
function sanitizeConnectionUrlForPg(rawUrl) {
  const isLocalHost = /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(rawUrl);
  const sslModeDisable = /[?&]sslmode=disable/i.test(rawUrl);
  if (isLocalHost || sslModeDisable) {
    return { connectionString: rawUrl, useSsl: false };
  }
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("sslcert");
    parsed.searchParams.delete("sslkey");
    parsed.searchParams.delete("sslrootcert");
    return { connectionString: parsed.toString(), useSsl: true };
  } catch {
    return { connectionString: rawUrl, useSsl: true };
  }
}
var createPool = () => {
  if (!global._postgresPool) {
    const { url: rawUrl } = getConnectionUrlInfo();
    const isServerless = Boolean(process.env["VERCEL"]);
    const maxConnections = isServerless ? 3 : 10;
    if (rawUrl) {
      const { connectionString, useSsl } = sanitizeConnectionUrlForPg(rawUrl);
      global._postgresPool = new Pool({
        connectionString,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
        max: maxConnections,
        connectionTimeoutMillis: 15e3
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env["SQL_HOST"],
        user: process.env["SQL_USER"],
        password: process.env["SQL_PASSWORD"],
        database: process.env["SQL_DB_NAME"],
        max: maxConnections,
        connectionTimeoutMillis: 15e3
      });
    }
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/routes/publicRoutes.ts
import { Router } from "express";
import { asc, eq as eq5 } from "drizzle-orm";

// src/db/seed.ts
import { count, eq, sql as sql2 } from "drizzle-orm";
var seedPromise = null;
var candleColumnsCache = null;
async function ensureCommercialSettingsRow() {
  const existing = await db.select({
    id: commercialSettings.id,
    storeName: commercialSettings.storeName
  }).from(commercialSettings).limit(1);
  if (existing.length === 0) {
    await db.insert(commercialSettings).values({
      storeName: "Lumina Velas",
      storeAddress: "Av. Pedro Vicente Maldonado y puente de Guajalo",
      pickupInstructions: "Presenta tu n\xFAmero de pedido al retirar en taller. Para pedidos con etiqueta personalizada coordinamos confirmaci\xF3n por WhatsApp.",
      whatsappBusinessPhone: process.env["WHATSAPP_BUSINESS_PHONE"]?.trim() || "593989953401",
      taxRatePercent: 0,
      adminClaimed: false
    });
  } else if (existing[0].storeName.toLowerCase().includes("albacora")) {
    await db.update(commercialSettings).set({
      storeName: "Lumina Velas",
      storeAddress: "Av. Pedro Vicente Maldonado y puente de Guajalo",
      pickupInstructions: "Presenta tu n\xFAmero de pedido al retirar en taller. Para pedidos con etiqueta personalizada coordinamos confirmaci\xF3n por WhatsApp.",
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq(commercialSettings.id, existing[0].id));
  }
  const ownerEmail = (process.env["ADMIN_EMAIL"] ?? "jostyn.tenorio10@gmail.com").trim().toLowerCase();
  if (ownerEmail) {
    await db.insert(admins).values({ email: ownerEmail, isActive: true }).onConflictDoNothing();
  }
}
async function queryCandleColumnsPresent() {
  const res = await db.execute(sql2`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'products' AND column_name = 'requires_candle_customization')
        OR (table_name = 'order_items' AND column_name = 'candle_aroma')
      )
  `);
  const rows = Array.isArray(res.rows) ? res.rows : [];
  const hasProdCol = rows.some(
    (r) => r["table_name"] === "products" && r["column_name"] === "requires_candle_customization"
  );
  const hasOrderCol = rows.some(
    (r) => r["table_name"] === "order_items" && r["column_name"] === "candle_aroma"
  );
  return hasProdCol && hasOrderCol;
}
async function hasCandleSchemaColumns() {
  if (candleColumnsCache === true) return true;
  if (candleColumnsCache === false) return false;
  try {
    if (await queryCandleColumnsPresent()) {
      candleColumnsCache = true;
      return true;
    }
    try {
      await db.execute(sql2`
        ALTER TABLE "products"
        ADD COLUMN IF NOT EXISTS "requires_candle_customization" boolean DEFAULT true NOT NULL
      `);
      await db.execute(sql2`
        ALTER TABLE "order_items"
        ADD COLUMN IF NOT EXISTS "candle_aroma" text,
        ADD COLUMN IF NOT EXISTS "candle_color" text,
        ADD COLUMN IF NOT EXISTS "custom_label_requested" boolean,
        ADD COLUMN IF NOT EXISTS "custom_label_text" text,
        ADD COLUMN IF NOT EXISTS "custom_label_style" text
      `);
    } catch {
    }
    candleColumnsCache = await queryCandleColumnsPresent();
    return candleColumnsCache;
  } catch {
    candleColumnsCache = false;
    return false;
  }
}
async function ensureSchemaTables() {
  try {
    const check2 = await db.execute(sql2`
      SELECT
        to_regclass('public.users') AS t_users,
        to_regclass('public.admins') AS t_admins,
        to_regclass('public.categories') AS t_categories,
        to_regclass('public.products') AS t_products,
        to_regclass('public.customers') AS t_customers,
        to_regclass('public.addresses') AS t_addresses,
        to_regclass('public.commercial_settings') AS t_settings,
        to_regclass('public.delivery_settings') AS t_delivery,
        to_regclass('public.bank_accounts') AS t_banks,
        to_regclass('public.orders') AS t_orders,
        to_regclass('public.order_items') AS t_items,
        to_regclass('public.payments') AS t_payments,
        to_regclass('public.transaction_references') AS t_refs,
        to_regclass('public.order_status_history') AS t_history,
        to_regclass('public.notification_logs') AS t_logs
    `);
    const row = Array.isArray(check2.rows) ? check2.rows[0] : void 0;
    if (row && Object.values(row).every((v) => v !== null && v !== void 0)) {
      return;
    }
  } catch {
  }
  const statements = [
    sql2`CREATE TABLE IF NOT EXISTS "users" (
      "id" serial PRIMARY KEY NOT NULL,
      "uid" text NOT NULL,
      "email" text NOT NULL,
      "full_name" text,
      "role" text DEFAULT 'customer' NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "users_uid_unique" UNIQUE("uid")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "admins" (
      "id" serial PRIMARY KEY NOT NULL,
      "user_id" integer REFERENCES "public"."users"("id"),
      "email" text NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "admins_email_unique" UNIQUE("email")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "categories" (
      "id" serial PRIMARY KEY NOT NULL,
      "slug" text NOT NULL,
      "name" text NOT NULL,
      "description" text NOT NULL,
      "sort_order" integer DEFAULT 0 NOT NULL,
      CONSTRAINT "categories_slug_unique" UNIQUE("slug")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "products" (
      "id" serial PRIMARY KEY NOT NULL,
      "slug" text NOT NULL,
      "category_id" integer NOT NULL REFERENCES "public"."categories"("id"),
      "kicker" text NOT NULL,
      "name" text NOT NULL,
      "description" text NOT NULL,
      "price_cents" integer NOT NULL,
      "image" text NOT NULL,
      "image_alt" text NOT NULL,
      "requires_empanada_filling" boolean DEFAULT false NOT NULL,
      "requires_candle_customization" boolean DEFAULT true NOT NULL,
      "has_morocho_options" boolean DEFAULT false NOT NULL,
      "is_available" boolean DEFAULT true NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "products_slug_unique" UNIQUE("slug"),
      CONSTRAINT "products_price_positive" CHECK ("products"."price_cents" > 0)
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "customers" (
      "id" serial PRIMARY KEY NOT NULL,
      "user_id" integer REFERENCES "public"."users"("id"),
      "full_name" text NOT NULL,
      "email" text NOT NULL,
      "phone" text NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "addresses" (
      "id" serial PRIMARY KEY NOT NULL,
      "customer_id" integer NOT NULL REFERENCES "public"."customers"("id"),
      "street_address" text NOT NULL,
      "sector" text NOT NULL,
      "reference_note" text,
      "city" text DEFAULT 'Quito' NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "commercial_settings" (
      "id" serial PRIMARY KEY NOT NULL,
      "store_name" text DEFAULT 'Lumina Velas' NOT NULL,
      "store_address" text DEFAULT 'Av. Pedro Vicente Maldonado y puente de Guajalo' NOT NULL,
      "pickup_instructions" text DEFAULT 'Presenta tu número de pedido al retirar en taller. Para pedidos con etiqueta personalizada coordinamos confirmación por WhatsApp.' NOT NULL,
      "whatsapp_business_phone" text DEFAULT '593989953401' NOT NULL,
      "tax_rate_percent" integer DEFAULT 0 NOT NULL,
      "admin_password_hash" text,
      "admin_claimed" boolean DEFAULT false NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "delivery_settings" (
      "id" serial PRIMARY KEY NOT NULL,
      "sector_name" text NOT NULL,
      "fee_cents" integer NOT NULL,
      "free_threshold_cents" integer,
      "estimated_minutes" integer DEFAULT 35 NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      CONSTRAINT "delivery_settings_sector_name_unique" UNIQUE("sector_name"),
      CONSTRAINT "delivery_fee_non_negative" CHECK ("delivery_settings"."fee_cents" >= 0)
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "bank_accounts" (
      "id" serial PRIMARY KEY NOT NULL,
      "code" text NOT NULL,
      "bank_name" text NOT NULL,
      "channel_label" text NOT NULL,
      "account_type" text NOT NULL,
      "account_number" text NOT NULL,
      "holder_name" text NOT NULL,
      "holder_id" text NOT NULL,
      "accent_hex" text DEFAULT '#FFDD00' NOT NULL,
      "badge_text" text DEFAULT 'BANCO' NOT NULL,
      "instructions" text NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "bank_accounts_code_unique" UNIQUE("code")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "orders" (
      "id" serial PRIMARY KEY NOT NULL,
      "order_number" text NOT NULL,
      "customer_id" integer NOT NULL REFERENCES "public"."customers"("id"),
      "address_id" integer REFERENCES "public"."addresses"("id"),
      "delivery_mode" text NOT NULL,
      "delivery_sector" text,
      "operational_status" text DEFAULT 'PENDIENTE DE PAGO' NOT NULL,
      "payment_status" text DEFAULT 'PENDING' NOT NULL,
      "subtotal_cents" integer NOT NULL,
      "delivery_fee_cents" integer DEFAULT 0 NOT NULL,
      "total_cents" integer NOT NULL,
      "order_notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "orders_order_number_unique" UNIQUE("order_number"),
      CONSTRAINT "orders_delivery_mode_valid" CHECK ("orders"."delivery_mode" IN ('retiro', 'domicilio')),
      CONSTRAINT "orders_operational_status_valid" CHECK ("orders"."operational_status" IN ('PENDIENTE DE PAGO', 'PAGADO', 'PREPARANDO', 'LISTO PARA RETIRAR', 'EN CAMINO', 'ENTREGADO', 'CANCELADO')),
      CONSTRAINT "orders_payment_status_valid" CHECK ("orders"."payment_status" IN ('PENDING', 'PROCESSING', 'APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'REFUNDED')),
      CONSTRAINT "orders_financial_consistency" CHECK (("orders"."operational_status" IN ('PENDIENTE DE PAGO', 'CANCELADO')) OR ("orders"."payment_status" = 'APPROVED')),
      CONSTRAINT "orders_amounts_valid" CHECK ("orders"."subtotal_cents" > 0 AND "orders"."delivery_fee_cents" >= 0 AND "orders"."total_cents" = "orders"."subtotal_cents" + "orders"."delivery_fee_cents")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "order_items" (
      "id" serial PRIMARY KEY NOT NULL,
      "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
      "product_id" integer NOT NULL REFERENCES "public"."products"("id"),
      "product_name" text NOT NULL,
      "unit_price_cents" integer NOT NULL,
      "quantity" integer NOT NULL,
      "line_total_cents" integer NOT NULL,
      "empanada_filling" text,
      "empanada_finish" text,
      "morocho_temp" text,
      "morocho_raisins" boolean,
      "candle_aroma" text,
      "candle_color" text,
      "custom_label_requested" boolean,
      "custom_label_text" text,
      "custom_label_style" text,
      "item_notes" text,
      CONSTRAINT "order_items_qty_positive" CHECK ("order_items"."quantity" > 0),
      CONSTRAINT "order_items_line_total_valid" CHECK ("order_items"."line_total_cents" = "order_items"."unit_price_cents" * "order_items"."quantity")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "payments" (
      "id" serial PRIMARY KEY NOT NULL,
      "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
      "provider" text NOT NULL,
      "payment_method" text NOT NULL,
      "status" text DEFAULT 'PENDING' NOT NULL,
      "amount_cents" integer NOT NULL,
      "currency" text DEFAULT 'USD' NOT NULL,
      "idempotency_key" text NOT NULL,
      "kushki_session_id" text,
      "kushki_ticket_number" text,
      "kushki_checkout_url" text,
      "bank_name" text,
      "transfer_reference" text,
      "cash_pin" text,
      "failure_code" text,
      "failure_reason" text,
      "provider_payload" text,
      "paid_at" timestamp,
      "expires_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "payments_idempotency_key_unique" UNIQUE("idempotency_key"),
      CONSTRAINT "payments_status_valid" CHECK ("payments"."status" IN ('PENDING', 'PROCESSING', 'APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'REFUNDED')),
      CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount_cents" > 0)
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "transaction_references" (
      "id" serial PRIMARY KEY NOT NULL,
      "payment_id" integer NOT NULL REFERENCES "public"."payments"("id") ON DELETE cascade,
      "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
      "reference_code" text NOT NULL,
      "webhook_event_id" text,
      "provider_status" text NOT NULL,
      "verified_signature" boolean DEFAULT false NOT NULL,
      "raw_payload" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "transaction_references_webhook_event_id_unique" UNIQUE("webhook_event_id")
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "order_status_history" (
      "id" serial PRIMARY KEY NOT NULL,
      "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
      "previous_operational_status" text,
      "new_operational_status" text NOT NULL,
      "previous_payment_status" text,
      "new_payment_status" text NOT NULL,
      "changed_by" text NOT NULL,
      "reason" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    )`,
    sql2`CREATE TABLE IF NOT EXISTS "notification_logs" (
      "id" serial PRIMARY KEY NOT NULL,
      "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
      "channel" text NOT NULL,
      "event_type" text NOT NULL,
      "recipient" text NOT NULL,
      "delivery_status" text NOT NULL,
      "message_body" text NOT NULL,
      "provider_response" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    )`
  ];
  for (const stmt of statements) {
    try {
      await db.execute(stmt);
    } catch {
    }
  }
}
async function ensureSeeded() {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}
var CANDLE_CATEGORIES = [
  {
    slug: "ositos-recuerdos",
    name: "Ositos, Frascos y Recuerdos",
    description: "Velas en frascos con ositos de cera, flores preservadas, cajas burbuja y recuerdos personalizados para eventos.",
    sortOrder: 1
  },
  {
    slug: "postres-esculturas",
    name: "Postres Gourmet y Ediciones",
    description: "Cupcakes, parfaits, mini tortas glaseadas y vasos cerveceros esculpidos a mano en cera arom\xE1tica.",
    sortOrder: 2
  }
];
var CANDLE_PRODUCTS = [
  {
    slug: "vela-frasco-osito-flores",
    categorySlug: "ositos-recuerdos",
    kicker: "Frasco Tapa Dorada \xB7 180 g",
    name: "Vela Osito en Frasco con Flores Secas",
    description: "Vela artesanal de cera de soya con tierno osito decorativo, coraz\xF3n en relieve y flores naturales preservadas en frasco herm\xE9tico.",
    priceCents: 850,
    image: "/assets/aistudio/1797119709888_7415b594.jpg",
    imageAlt: "Dos frascos de vidrio con tapa dorada y velas de osito en tonos durazno y menta con flores preservadas"
  },
  {
    slug: "vela-vaso-prosperidad-osito",
    categorySlug: "ositos-recuerdos",
    kicker: "Vaso Cristal Marmolado \xB7 220 g",
    name: "Vela Vaso Osito & Frase Personalizada",
    description: "Vela en vaso de vidrio curvo con base marmolada, osito arom\xE1tico, flores azules preservadas y vinil con la palabra o nombre que elijas.",
    priceCents: 1100,
    image: "/assets/aistudio/1797119691045_a678692f.jpg",
    imageAlt: "Vela en vaso curvo con efecto marmolado, osito de cera, flores azules y frase Prosperidad en vinil"
  },
  {
    slug: "vela-recuerdo-corcho-evento",
    categorySlug: "ositos-recuerdos",
    kicker: "Edici\xF3n Eventos & Bodas \xB7 160 g",
    name: "Vela Recuerdo en Frasco Corcho",
    description: "Frasco con tap\xF3n de corcho, lazo de sat\xEDn, figuras arom\xE1ticas en capas, nombre en vinil y tarjeta impresa personalizada para tu evento.",
    priceCents: 950,
    image: "/assets/aistudio/1797119981074_b962733d.jpg",
    imageAlt: "Vela recuerdo en frasco con corcho, cinta roja, nombre en vinil y tarjeta conmemorativa floral"
  },
  {
    slug: "vela-cubo-burbuja-regalo",
    categorySlug: "ositos-recuerdos",
    kicker: "Cubo Escultural & Caja Kraft \xB7 150 g",
    name: "Vela Cubo Burbuja en Caja de Regalo",
    description: "Vela geom\xE9trica estilo burbuja elaborada con cera vegetal de quemado limpio, presentada en caja kraft con visor transparente y sello.",
    priceCents: 650,
    image: "/assets/aistudio/1797119968038_1b23815f.jpg",
    imageAlt: "Vela cubo burbuja tono amarillo pastel dentro de caja kraft con ventana transparente y etiqueta superior"
  },
  {
    slug: "vela-bautizo-osito-celeste",
    categorySlug: "ositos-recuerdos",
    kicker: "Recuerdo Bautizo & Baby Shower \xB7 170 g",
    name: "Vela Recuerdo Bautizo Osito Celeste",
    description: "Frasco con tap\xF3n de corcho, lazo dorado de sat\xEDn, osito en cera vegetal, nombre en vinil personalizado y tarjeta conmemorativa de evento.",
    priceCents: 1e3,
    image: "/assets/aistudio/1797254688918_2f096877.jpg",
    imageAlt: "Vela recuerdo de bautizo en frasco con corcho, cinta dorada, osito celeste, nombre Milan en vinil y tarjeta colgante"
  },
  {
    slug: "vela-cupcake-caramelo",
    categorySlug: "postres-esculturas",
    kicker: "Reposter\xEDa Arom\xE1tica \xB7 190 g",
    name: "Vela Cupcake Caramelo & Frambuesa",
    description: "Cupcake escult\xF3rico con base acanalada de cacao, crema batida en cera, ba\xF1o de caramelo dorado y frambuesas artesanales.",
    priceCents: 750,
    image: "/assets/aistudio/1797119749282_d2b29752.jpg",
    imageAlt: "Vela en forma de cupcake con base chocolate, crema blanca, caramelo y frambuesas en cera"
  },
  {
    slug: "vela-parfait-crema",
    categorySlug: "postres-esculturas",
    kicker: "Vaso Estriado \xB7 240 g",
    name: "Vela Parfait Crema & Chocolate",
    description: "Vaso de cristal acanalado relleno con capas de crema batida arom\xE1tica, salsa de caramelo y chocolate en cera, barquillo y frutos.",
    priceCents: 1050,
    image: "/assets/aistudio/1797119774013_bfa07c15.jpg",
    imageAlt: "Vela parfait en vaso estriado con crema batida, chocolate, caramelo y frambuesas"
  },
  {
    slug: "vela-copa-berry-crumble",
    categorySlug: "postres-esculturas",
    kicker: "Copa Gourmet \xB7 260 g",
    name: "Vela Copa Berry Crumble & Vainilla",
    description: "Copa elegante con textura tipo crumble de galleta, capas cremosas de cera vegetal y topping de ar\xE1ndanos y frambuesas.",
    priceCents: 1200,
    image: "/assets/aistudio/1797119812852_ba57cd3f.jpg",
    imageAlt: "Vela artesanal en copa de vidrio simulando parfait de crumble de galleta con crema y frutos rojos"
  },
  {
    slug: "vela-cerveza-espumosa",
    categorySlug: "postres-esculturas",
    kicker: "Cera Gel & Espuma \xB7 250 g",
    name: "Vela Cerveza Artesanal Espumosa",
    description: "Vaso cervecero con cera gel transl\xFAcida dorada de burbujas encapsuladas y corona de espuma blanca perfumada. Regalo original.",
    priceCents: 900,
    image: "/assets/aistudio/1797119790230_c6bcb8ca.jpg",
    imageAlt: "Vela decorativa en vaso cervecero con cera gel dorada con burbujas y espuma blanca encendida"
  },
  {
    slug: "vela-minitorta-drip",
    categorySlug: "postres-esculturas",
    kicker: "Mini Torta Esculpida \xB7 230 g",
    name: "Vela Mini Torta Drip Glaseada",
    description: "Mini pastel decorativo con efecto drip glaseado en cera, ar\xE1ndanos oscuros y frambuesas en relieve. Ideal para celebrar y regalar.",
    priceCents: 1150,
    image: "/assets/aistudio/1797119856909_538e82f2.jpg",
    imageAlt: "Vela mini torta rosa pastel con glaseado blanco drip, frambuesas y ar\xE1ndanos sobre plato cer\xE1mico"
  },
  {
    slug: "vela-pastelito-toppings",
    categorySlug: "postres-esculturas",
    kicker: "Con Caja Visor Blanca \xB7 200 g",
    name: "Vela Pastelito Crema & Toppings",
    description: "Pastelito pastel coronado con crema batida en cera y figuritas dulces de colores. Lista para regalar en elegante caja con visor.",
    priceCents: 950,
    image: "/assets/aistudio/1797119922244_aea9270e.jpg",
    imageAlt: "Vela pastelito rosa con crema batida y toppings coloridos junto a cajas blancas con visor transparente"
  }
];
async function runSeed() {
  await ensureSchemaTables();
  await ensureCommercialSettingsRow();
  const hasCandleCols = await hasCandleSchemaColumns();
  for (const cat of CANDLE_CATEGORIES) {
    await db.insert(categories).values(cat).onConflictDoNothing();
  }
  const allCats = await db.select().from(categories);
  const catBySlug = new Map(allCats.map((c) => [c.slug, c]));
  for (const p of CANDLE_PRODUCTS) {
    const cat = catBySlug.get(p.categorySlug);
    if (!cat) continue;
    const existing = await db.select({ id: products.id }).from(products).where(eq(products.slug, p.slug)).limit(1);
    if (existing.length === 0) {
      const baseValues = {
        slug: p.slug,
        categoryId: cat.id,
        kicker: p.kicker,
        name: p.name,
        description: p.description,
        priceCents: p.priceCents,
        image: p.image,
        imageAlt: p.imageAlt,
        requiresEmpanadaFilling: false,
        hasMorochoOptions: false,
        isAvailable: true
      };
      if (hasCandleCols) {
        await db.insert(products).values({
          ...baseValues,
          requiresCandleCustomization: true
        });
      } else {
        await db.insert(products).values(baseValues);
      }
    }
  }
  const [{ value: deliveryCount }] = await db.select({ value: count() }).from(deliverySettings);
  if (deliveryCount === 0) {
    await db.insert(deliverySettings).values([
      {
        sectorName: "Centro / Sur",
        feeCents: 175,
        freeThresholdCents: 2e3,
        estimatedMinutes: 35,
        isActive: true
      },
      {
        sectorName: "Norte / Valles",
        feeCents: 250,
        freeThresholdCents: 2500,
        estimatedMinutes: 45,
        isActive: true
      }
    ]).onConflictDoNothing();
  }
  const [{ value: bankCount }] = await db.select({ value: count() }).from(bankAccounts);
  if (bankCount === 0) {
    await db.insert(bankAccounts).values([
      {
        code: "pichincha",
        bankName: "Banco Pichincha",
        channelLabel: "Banca M\xF3vil Pichincha / Transferencia Directa",
        accountType: "Cuenta de Ahorros",
        accountNumber: "2204891753",
        holderName: "Jostyn Tenorio",
        holderId: "0928475103001",
        accentHex: "#FFDD00",
        badgeText: "PICHINCHA",
        instructions: "Abre tu app Banca M\xF3vil Pichincha, transfiere el monto exacto e incluye el n\xFAmero de pedido en la descripci\xF3n.",
        isActive: true
      },
      {
        code: "guayaquil",
        bankName: "Banco Guayaquil",
        channelLabel: "App Banco Guayaquil / Banco del Barrio",
        accountType: "Cuenta de Ahorros",
        accountNumber: "0045918234",
        holderName: "Jostyn Tenorio",
        holderId: "0928475103001",
        accentHex: "#D10074",
        badgeText: "GUAYAQUIL",
        instructions: "Ingresa a App Banco Guayaquil o Banco del Barrio, realiza la transferencia por el monto exacto y guarda tu comprobante.",
        isActive: true
      },
      {
        code: "deuna",
        bankName: "Deuna! (Banco Pichincha)",
        channelLabel: "Pago inmediato por app Deuna! / QR",
        accountType: "Deuna! / Celular o Cuenta",
        accountNumber: "0989953401",
        holderName: "Jostyn Tenorio",
        holderId: "0928475103001",
        accentHex: "#5B21B6",
        badgeText: "DEUNA!",
        instructions: "Transfiere por Deuna! al n\xFAmero registrado con el monto exacto y registra tu comprobante.",
        isActive: true
      }
    ]).onConflictDoNothing();
  }
}

// src/services/paymentService.ts
import crypto from "node:crypto";
import { and, desc, eq as eq2 } from "drizzle-orm";

// src/services/notificationService.ts
function buildMessages(input) {
  const totalStr = `$${(input.totalCents / 100).toFixed(2)}`;
  const refPart = input.referenceCode ? ` \xB7 Ref: ${input.referenceCode}` : "";
  const eventLabelMap = {
    ORDER_RECEIVED: "Pedido recibido (pendiente de pago)",
    PAYMENT_APPROVED: "Pago aprobado y confirmado",
    PAYMENT_DECLINED: "Pago rechazado por la entidad financiera",
    ORDER_PREPARING: "Tus velas est\xE1n en elaboraci\xF3n",
    ORDER_READY_FOR_PICKUP: "Tu pedido est\xE1 listo para retirar en taller",
    ORDER_ON_THE_WAY: "Tu pedido va en camino",
    ORDER_DELIVERED: "Pedido entregado"
  };
  const title = eventLabelMap[input.eventType];
  const text2 = [
    `Lumina Velas \u2014 ${title}`,
    `Pedido: ${input.orderNumber}`,
    `Cliente: ${input.customerName}`,
    `Estado del pago: ${input.paymentStatus}${refPart}`,
    `Estado operativo: ${input.operationalStatus}`,
    `Modalidad: ${input.deliveryMode === "domicilio" ? "Entrega a domicilio" : "Retiro en taller"}`,
    `Detalle: ${input.itemsSummary}`,
    `Total: ${totalStr}`
  ].join("\n");
  const whatsappText = [
    `*LUMINA VELAS \u2014 ${title.toUpperCase()}*`,
    `Pedido: *${input.orderNumber}*`,
    `Cliente: ${input.customerName} (${input.customerPhone})`,
    `Pago: *${input.paymentStatus}*${refPart}`,
    `Estado: ${input.operationalStatus}`,
    `Detalle: ${input.itemsSummary}`,
    `Total: *${totalStr}*`
  ].join("\n");
  return {
    subject: `Lumina Velas \xB7 ${title} (${input.orderNumber})`,
    text: text2,
    whatsappText
  };
}
async function dispatchOrderNotifications(input) {
  const { subject, text: text2, whatsappText } = buildMessages(input);
  const waToken = process.env["WHATSAPP_CLOUD_API_TOKEN"]?.trim();
  const waPhoneId = process.env["WHATSAPP_PHONE_NUMBER_ID"]?.trim();
  let waStatus = "skipped_no_credentials";
  let waResponse = "WHATSAPP_CLOUD_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID no configurados; enlace directo wa.me generado para env\xEDo manual.";
  if (waToken && waPhoneId) {
    try {
      const resp = await fetch(
        `https://graph.facebook.com/v20.0/${waPhoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${waToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: input.businessWhatsapp,
            type: "text",
            text: { body: whatsappText }
          })
        }
      );
      const bodyText = await resp.text();
      if (resp.ok) {
        waStatus = "sent";
        waResponse = bodyText.slice(0, 400);
      } else {
        waStatus = "failed";
        waResponse = `HTTP ${resp.status}: ${bodyText.slice(0, 400)}`;
      }
    } catch (err) {
      waStatus = "failed";
      waResponse = err instanceof Error ? err.message : "Error de red WhatsApp";
    }
  }
  await db.insert(notificationLogs).values({
    orderId: input.orderId,
    channel: "whatsapp",
    eventType: input.eventType,
    recipient: input.businessWhatsapp,
    deliveryStatus: waStatus,
    messageBody: whatsappText,
    providerResponse: waResponse
  });
  const emailConfigured = Boolean(
    process.env["SMTP_HOST"]?.trim() && process.env["SMTP_USER"]?.trim() && process.env["SMTP_PASS"]?.trim()
  );
  await db.insert(notificationLogs).values({
    orderId: input.orderId,
    channel: "email",
    eventType: input.eventType,
    recipient: input.customerEmail,
    deliveryStatus: emailConfigured ? "prepared" : "skipped_no_credentials",
    messageBody: `${subject}

${text2}`,
    providerResponse: emailConfigured ? "Correo preparado para despacho SMTP." : "SMTP_HOST/SMTP_USER/SMTP_PASS no configurados; notificaci\xF3n registrada en consola."
  });
}

// src/services/paymentService.ts
function getPublicPaymentConfig() {
  const payphoneToken = Boolean(process.env["PAYPHONE_TOKEN"]?.trim());
  const payphoneBoxToken = Boolean(process.env["PAYPHONE_BOX_TOKEN"]?.trim());
  const payphoneStoreId = Boolean(process.env["PAYPHONE_STORE_ID"]?.trim());
  const payphoneConfigured = payphoneToken && payphoneStoreId;
  const payphoneBoxConfigured = (payphoneBoxToken || payphoneToken) && payphoneStoreId;
  return {
    payphoneConfigured,
    payphoneBoxConfigured,
    supportedMethods: [
      "payphone",
      "direct_bank_transfer",
      "cash_on_delivery"
    ]
  };
}
function translateCardFailureReason(code, fallbackReason) {
  const cleanCode = (code ?? "").trim();
  const map = {
    "021": "Transacci\xF3n rechazada: fondos insuficientes en la cuenta o tarjeta.",
    "022": "Transacci\xF3n rechazada: no fue posible verificar el c\xF3digo CVV.",
    "023": "Transacci\xF3n rechazada: tarjeta bloqueada por el banco emisor.",
    "005": "Operaci\xF3n no autorizada por el banco emisor.",
    "014": "N\xFAmero de tarjeta inv\xE1lido.",
    "051": "Fondos insuficientes.",
    "054": "Tarjeta expirada."
  };
  if (cleanCode && map[cleanCode]) {
    return map[cleanCode];
  }
  return fallbackReason?.trim() || "La entidad financiera rechaz\xF3 el pago. Verifica tus datos o intenta con otro m\xE9todo.";
}
async function registerPendingDirectTransfer(params) {
  const orderRows = await db.select().from(orders).where(eq2(orders.orderNumber, params.orderNumber)).limit(1);
  const order = orderRows[0];
  if (!order) {
    throw new Error("NOT_FOUND:Pedido no encontrado.");
  }
  if (order.operationalStatus === "CANCELADO") {
    throw new Error("CONFLICT:Este pedido fue cancelado y no admite nuevos pagos.");
  }
  if (order.paymentStatus === "APPROVED") {
    throw new Error("CONFLICT:Este pedido ya fue pagado.");
  }
  const existingByKey = await db.select().from(payments).where(eq2(payments.idempotencyKey, params.idempotencyKey)).limit(1);
  if (existingByKey[0]) return existingByKey[0];
  const cleanCustRef = params.customerTransferRef?.trim();
  const shortOrderCode = order.orderNumber.replace(/^[A-Z]+-/, "");
  const buildRef = () => cleanCustRef ? `${cleanCustRef} (Ref ${shortOrderCode})` : `TRF-${shortOrderCode}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const activePending = await db.select().from(payments).where(
    and(
      eq2(payments.orderId, order.id),
      eq2(payments.provider, "direct_bank_transfer"),
      eq2(payments.status, "PENDING")
    )
  ).orderBy(desc(payments.createdAt)).limit(1);
  if (activePending[0]) {
    const current = activePending[0];
    const bankChanged = current.bankName !== params.bankName;
    const hasNewRef = Boolean(cleanCustRef);
    if (order.paymentStatus !== "PENDING") {
      await db.update(orders).set({ paymentStatus: "PENDING", updatedAt: /* @__PURE__ */ new Date() }).where(eq2(orders.id, order.id));
    }
    if (!bankChanged && !hasNewRef) {
      return current;
    }
    const updatedRef = hasNewRef ? `${cleanCustRef} (Ref ${shortOrderCode})` : current.transferReference || buildRef();
    const [updatedPayment] = await db.update(payments).set({
      bankName: params.bankName,
      transferReference: updatedRef,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(payments.id, current.id)).returning();
    await db.insert(transactionReferences).values({
      paymentId: current.id,
      orderId: order.id,
      referenceCode: updatedRef,
      providerStatus: "PENDING_BANK_RECONCILIATION_UPDATED",
      verifiedSignature: false,
      rawPayload: JSON.stringify({
        bankName: params.bankName,
        transferReference: updatedRef,
        customerReportedRef: cleanCustRef ?? null
      })
    });
    return updatedPayment;
  }
  const uniqueRef = buildRef();
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1e3);
  const [paymentRow] = await db.insert(payments).values({
    orderId: order.id,
    provider: "direct_bank_transfer",
    paymentMethod: "transfer",
    status: "PENDING",
    amountCents: order.totalCents,
    currency: "USD",
    idempotencyKey: params.idempotencyKey,
    bankName: params.bankName,
    transferReference: uniqueRef,
    expiresAt
  }).returning();
  if (order.paymentStatus !== "PENDING") {
    await db.update(orders).set({ paymentStatus: "PENDING", updatedAt: /* @__PURE__ */ new Date() }).where(eq2(orders.id, order.id));
  }
  await db.insert(transactionReferences).values({
    paymentId: paymentRow.id,
    orderId: order.id,
    referenceCode: uniqueRef,
    providerStatus: "PENDING_BANK_RECONCILIATION",
    verifiedSignature: false,
    rawPayload: JSON.stringify({
      bankName: params.bankName,
      transferReference: uniqueRef,
      customerReportedRef: cleanCustRef ?? null
    })
  });
  return paymentRow;
}
async function registerCashOnDelivery(params) {
  const [order] = await db.select().from(orders).where(eq2(orders.orderNumber, params.orderNumber)).limit(1);
  if (!order) {
    throw new Error("NOT_FOUND:Pedido no encontrado.");
  }
  if (order.operationalStatus === "CANCELADO") {
    throw new Error("CONFLICT:Este pedido fue cancelado y no admite nuevos pagos.");
  }
  if (order.paymentStatus === "APPROVED") {
    throw new Error("CONFLICT:Este pedido ya fue pagado.");
  }
  const existingByKey = await db.select().from(payments).where(eq2(payments.idempotencyKey, params.idempotencyKey)).limit(1);
  if (existingByKey[0]) return existingByKey[0];
  const activeCash = await db.select().from(payments).where(
    and(
      eq2(payments.orderId, order.id),
      eq2(payments.provider, "cash_on_delivery"),
      eq2(payments.status, "PENDING")
    )
  ).orderBy(desc(payments.createdAt)).limit(1);
  if (activeCash[0]) {
    if (order.paymentStatus !== "PENDING") {
      await db.update(orders).set({ paymentStatus: "PENDING", updatedAt: /* @__PURE__ */ new Date() }).where(eq2(orders.id, order.id));
    }
    return activeCash[0];
  }
  const cashRef = `EFECT-${order.orderNumber.replace(/^[A-Z]+-/, "")}`;
  const [paymentRow] = await db.insert(payments).values({
    orderId: order.id,
    provider: "cash_on_delivery",
    paymentMethod: "cash",
    status: "PENDING",
    amountCents: order.totalCents,
    currency: "USD",
    idempotencyKey: params.idempotencyKey,
    transferReference: cashRef
  }).returning();
  if (order.paymentStatus !== "PENDING") {
    await db.update(orders).set({ paymentStatus: "PENDING", updatedAt: /* @__PURE__ */ new Date() }).where(eq2(orders.id, order.id));
  }
  return paymentRow;
}
async function applyAuthoritativePaymentTransition(params) {
  if (!params.verifiedSignature) {
    throw new Error("UNAUTHORIZED:Notificaci\xF3n sin verificaci\xF3n del servidor.");
  }
  const existingEvents = await db.select().from(transactionReferences).where(eq2(transactionReferences.webhookEventId, params.webhookEventId)).limit(1);
  if (existingEvents[0]) {
    return { duplicate: true, orderId: existingEvents[0].orderId };
  }
  const result = await db.transaction(async (tx) => {
    const paymentRows = await tx.select().from(payments).where(eq2(payments.id, params.paymentId)).limit(1);
    const payment = paymentRows[0];
    if (!payment) {
      throw new Error("NOT_FOUND:Pago no encontrado.");
    }
    const orderRows = await tx.select().from(orders).where(eq2(orders.id, payment.orderId)).limit(1);
    const order = orderRows[0];
    if (!order) {
      throw new Error("NOT_FOUND:Pedido asociado no encontrado.");
    }
    await tx.insert(transactionReferences).values({
      paymentId: payment.id,
      orderId: order.id,
      referenceCode: params.referenceCode,
      webhookEventId: params.webhookEventId,
      providerStatus: params.providerStatus,
      verifiedSignature: params.verifiedSignature,
      rawPayload: params.rawPayload
    });
    if (payment.status === "APPROVED" && params.newStatus !== "REFUNDED") {
      return { duplicate: false, ignored: true, order };
    }
    const translatedFailure = params.newStatus === "DECLINED" ? translateCardFailureReason(params.failureCode, params.failureReason) : params.failureReason ?? null;
    await tx.update(payments).set({
      status: params.newStatus,
      providerTicketNumber: params.referenceCode || payment.providerTicketNumber,
      failureCode: params.failureCode ?? payment.failureCode,
      failureReason: translatedFailure,
      providerPayload: params.rawPayload,
      paidAt: params.newStatus === "APPROVED" ? /* @__PURE__ */ new Date() : payment.paidAt,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(payments.id, payment.id));
    const prevOpStatus = order.operationalStatus;
    const prevPayStatus = order.paymentStatus;
    let nextOpStatus = prevOpStatus;
    if (params.newStatus === "APPROVED") {
      nextOpStatus = "PAGADO";
    } else if (params.newStatus === "DECLINED" || params.newStatus === "CANCELLED" || params.newStatus === "EXPIRED") {
      nextOpStatus = "PENDIENTE DE PAGO";
    } else if (params.newStatus === "REFUNDED") {
      nextOpStatus = "CANCELADO";
    }
    const [updatedOrder] = await tx.update(orders).set({
      paymentStatus: params.newStatus,
      operationalStatus: nextOpStatus,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(orders.id, order.id)).returning();
    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      previousOperationalStatus: prevOpStatus,
      newOperationalStatus: nextOpStatus,
      previousPaymentStatus: prevPayStatus,
      newPaymentStatus: params.newStatus,
      changedBy: params.changedBy,
      reason: translatedFailure || `Confirmaci\xF3n verificada (${params.providerStatus}) Ref: ${params.referenceCode}`
    });
    return { duplicate: false, ignored: false, order: updatedOrder };
  });
  if (!result.duplicate && !result.ignored && result.order) {
    const [customer] = await db.select().from(customers).where(eq2(customers.id, result.order.customerId)).limit(1);
    const items = await db.select().from(orderItems).where(eq2(orderItems.orderId, result.order.id));
    const [settings] = await db.select().from(commercialSettings).limit(1);
    if (params.newStatus === "APPROVED" || params.newStatus === "DECLINED") {
      await dispatchOrderNotifications({
        orderId: result.order.id,
        orderNumber: result.order.orderNumber,
        eventType: params.newStatus === "APPROVED" ? "PAYMENT_APPROVED" : "PAYMENT_DECLINED",
        customerName: customer?.fullName ?? "Cliente",
        customerEmail: customer?.email ?? "",
        customerPhone: customer?.phone ?? "",
        businessWhatsapp: settings?.whatsappBusinessPhone ?? "593989953401",
        totalCents: result.order.totalCents,
        paymentStatus: result.order.paymentStatus,
        operationalStatus: result.order.operationalStatus,
        referenceCode: params.referenceCode,
        deliveryMode: result.order.deliveryMode,
        itemsSummary: items.map((i) => {
          const parts = [
            i.candleAroma,
            i.candleColor,
            i.customLabelRequested && i.customLabelText ? `Etiqueta: "${i.customLabelText}"` : null,
            i.empanadaFilling
          ].filter(Boolean);
          return `${i.quantity}x ${i.productName}${parts.length ? ` (${parts.join(" \xB7 ")})` : ""}`;
        }).join(", ")
      });
    }
  }
  return result;
}

// src/services/payphoneService.ts
import crypto2 from "node:crypto";
import { and as and2, desc as desc2, eq as eq3 } from "drizzle-orm";
function getPayphoneConfig() {
  const token = process.env["PAYPHONE_TOKEN"]?.trim() || "";
  const boxToken = process.env["PAYPHONE_BOX_TOKEN"]?.trim() || token;
  const storeId = process.env["PAYPHONE_STORE_ID"]?.trim() || "";
  const rawBaseUrl = (process.env["PAYPHONE_API_URL"]?.trim() || "https://pay.payphonetodoesposible.com").replace(/\/+$/, "").replace(/\/api$/i, "");
  const baseUrl = /^https:\/\//i.test(rawBaseUrl) ? rawBaseUrl : "https://pay.payphonetodoesposible.com";
  return {
    configured: Boolean(token && storeId),
    boxConfigured: Boolean(boxToken && storeId),
    token,
    boxToken,
    storeId,
    baseUrl
  };
}
function normalizeEcuadorPhoneForPayphone(rawPhone) {
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) {
    throw new Error("VALIDATION:El pedido no tiene un n\xFAmero telef\xF3nico v\xE1lido para PayPhone.");
  }
  if (digits.startsWith("593") && digits.length >= 11) {
    return `+${digits}`;
  }
  if (digits.startsWith("0") && digits.length >= 9) {
    return `+593${digits.slice(1)}`;
  }
  if (rawPhone.trim().startsWith("+") && digits.length >= 8) {
    return `+${digits}`;
  }
  return `+593${digits}`;
}
function parseAndValidateIdentification(raw) {
  const cleaned = raw.replace(/[\s-]/g, "").trim().toUpperCase();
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
    "VALIDATION:Ingresa una c\xE9dula (10 d\xEDgitos), RUC (13 d\xEDgitos) o pasaporte v\xE1lido."
  );
}
function computePayphoneAmounts(totalCents, taxRatePercent) {
  const rate = Number.isFinite(taxRatePercent) && taxRatePercent > 0 ? taxRatePercent : 0;
  if (rate <= 0) {
    return {
      amount: totalCents,
      amountWithoutTax: totalCents,
      amountWithTax: 0,
      tax: 0
    };
  }
  const amountWithTax = Math.round(totalCents / (1 + rate / 100));
  const tax = totalCents - amountWithTax;
  return {
    amount: totalCents,
    amountWithoutTax: 0,
    amountWithTax,
    tax
  };
}
function buildClientTransactionId(orderNumber) {
  const cleanOrderNum = orderNumber.replace(/[^A-Za-z0-9]/g, "");
  return `PP${cleanOrderNum.slice(-9)}${crypto2.randomBytes(2).toString("hex").toUpperCase()}`.slice(0, 15);
}
async function createPayphoneBoxSession(params) {
  const cfg = getPayphoneConfig();
  if (!cfg.boxConfigured) {
    throw new Error(
      "CONFIG_MISSING:PayPhone Cajita de Pagos requiere configurar PAYPHONE_TOKEN (o PAYPHONE_BOX_TOKEN) y PAYPHONE_STORE_ID en Secrets del servidor."
    );
  }
  const parsedDoc = parseAndValidateIdentification(params.documentId);
  const [order] = await db.select().from(orders).where(eq3(orders.orderNumber, params.orderNumber)).limit(1);
  if (!order) {
    throw new Error("NOT_FOUND:Pedido no encontrado.");
  }
  if (order.operationalStatus === "CANCELADO") {
    throw new Error("CONFLICT:Este pedido fue cancelado y no admite pagos.");
  }
  if (order.paymentStatus === "APPROVED") {
    throw new Error("CONFLICT:Este pedido ya registra un pago aprobado.");
  }
  const [customer] = await db.select().from(customers).where(eq3(customers.id, order.customerId)).limit(1);
  if (!customer || !customer.email || !customer.phone) {
    throw new Error(
      "VALIDATION:El pedido no tiene correo o tel\xE9fono del cliente registrados."
    );
  }
  const [settings] = await db.select({ taxRatePercent: commercialSettings.taxRatePercent }).from(commercialSettings).limit(1);
  const taxRatePercent = settings?.taxRatePercent ?? 0;
  const amounts = computePayphoneAmounts(order.totalCents, taxRatePercent);
  const phoneNumber = normalizeEcuadorPhoneForPayphone(customer.phone);
  const baseAppUrl = params.appUrl.replace(/\/$/, "");
  const responseUrl = `${baseAppUrl}/?payphone=box`;
  const existingByKey = await db.select().from(payments).where(eq3(payments.idempotencyKey, params.idempotencyKey)).limit(1);
  let paymentRow = existingByKey[0];
  if (!paymentRow) {
    const activeSession = await db.select().from(payments).where(
      and2(
        eq3(payments.orderId, order.id),
        eq3(payments.provider, "payphone"),
        eq3(payments.status, "PROCESSING")
      )
    ).orderBy(desc2(payments.createdAt)).limit(1);
    if (activeSession[0] && activeSession[0].providerSessionId) {
      paymentRow = activeSession[0];
    }
  }
  if (!paymentRow || !paymentRow.providerSessionId) {
    const clientTxId = buildClientTransactionId(order.orderNumber);
    const [inserted] = await db.insert(payments).values({
      orderId: order.id,
      provider: "payphone",
      paymentMethod: "card",
      status: "PROCESSING",
      amountCents: order.totalCents,
      currency: "USD",
      idempotencyKey: params.idempotencyKey,
      providerSessionId: clientTxId,
      providerPayload: JSON.stringify({
        mode: "payphone_payment_box_v1.1",
        identificationType: parsedDoc.identificationType
      }),
      expiresAt: new Date(Date.now() + 15 * 60 * 1e3)
    }).returning();
    paymentRow = inserted;
    await db.update(orders).set({ paymentStatus: "PROCESSING", updatedAt: /* @__PURE__ */ new Date() }).where(eq3(orders.id, order.id));
  }
  return {
    paymentId: paymentRow.id,
    orderNumber: order.orderNumber,
    token: cfg.boxToken,
    storeId: cfg.storeId,
    clientTransactionId: paymentRow.providerSessionId,
    amount: amounts.amount,
    amountWithoutTax: amounts.amountWithoutTax,
    amountWithTax: amounts.amountWithTax,
    tax: amounts.tax,
    service: 0,
    tip: 0,
    currency: "USD",
    reference: `Lumina Velas ${order.orderNumber}`.slice(0, 100),
    email: customer.email.trim(),
    phoneNumber,
    documentId: parsedDoc.documentId,
    identificationType: parsedDoc.identificationType,
    timeZone: -5,
    lang: "es",
    defaultMethod: "card",
    responseUrl
  };
}
async function createPayphoneSession(params) {
  const cfg = getPayphoneConfig();
  const [order] = await db.select().from(orders).where(eq3(orders.orderNumber, params.orderNumber)).limit(1);
  if (!order) {
    throw new Error("NOT_FOUND:Pedido no encontrado.");
  }
  if (order.operationalStatus === "CANCELADO") {
    throw new Error("CONFLICT:Este pedido fue cancelado y no admite pagos.");
  }
  if (order.paymentStatus === "APPROVED") {
    throw new Error("CONFLICT:Este pedido ya registra un pago aprobado.");
  }
  const existingByKey = await db.select().from(payments).where(eq3(payments.idempotencyKey, params.idempotencyKey)).limit(1);
  if (existingByKey[0]) return existingByKey[0];
  const activeSession = await db.select().from(payments).where(
    and2(
      eq3(payments.orderId, order.id),
      eq3(payments.provider, "payphone"),
      eq3(payments.status, "PROCESSING")
    )
  ).orderBy(desc2(payments.createdAt)).limit(1);
  if (activeSession[0] && activeSession[0].providerCheckoutUrl) {
    return activeSession[0];
  }
  if (!cfg.configured) {
    throw new Error(
      "CONFIG_MISSING:PayPhone Ecuador requiere configurar PAYPHONE_TOKEN y PAYPHONE_STORE_ID en Secrets del servidor."
    );
  }
  const [settings] = await db.select({ taxRatePercent: commercialSettings.taxRatePercent }).from(commercialSettings).limit(1);
  const amounts = computePayphoneAmounts(
    order.totalCents,
    settings?.taxRatePercent ?? 0
  );
  const clientTxId = buildClientTransactionId(order.orderNumber);
  const baseAppUrl = params.appUrl.replace(/\/$/, "");
  const responseUrl = `${baseAppUrl}/?orden=${encodeURIComponent(order.orderNumber)}&payphone=1`;
  const cancellationUrl = `${baseAppUrl}/?orden=${encodeURIComponent(order.orderNumber)}&payphone=cancelled`;
  const payload = {
    amount: amounts.amount,
    amountWithoutTax: amounts.amountWithoutTax,
    amountWithTax: amounts.amountWithTax,
    tax: amounts.tax,
    service: 0,
    tip: 0,
    currency: "USD",
    reference: `Lumina Velas Pedido ${order.orderNumber}`,
    clientTransactionId: clientTxId,
    storeId: cfg.storeId,
    responseUrl,
    cancellationUrl
  };
  const resp = await fetch(`${cfg.baseUrl}/api/button/Prepare`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.token}`
    },
    body: JSON.stringify(payload)
  });
  const rawText = await resp.text();
  let parsed = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
  }
  const checkoutUrl = parsed.payWithCard || parsed.payWithPayPhone;
  if (!resp.ok || !checkoutUrl) {
    console.error("PayPhone Prepare error:", resp.status, rawText);
    throw new Error(
      `PROVIDER_ERROR:${parsed.message || "No se pudo inicializar el bot\xF3n de pagos PayPhone Ecuador."}`
    );
  }
  const [paymentRow] = await db.insert(payments).values({
    orderId: order.id,
    provider: "payphone",
    paymentMethod: "card",
    status: "PROCESSING",
    amountCents: order.totalCents,
    currency: "USD",
    idempotencyKey: params.idempotencyKey,
    providerSessionId: clientTxId,
    providerTicketNumber: parsed.paymentId ? String(parsed.paymentId) : null,
    providerCheckoutUrl: checkoutUrl,
    providerPayload: rawText,
    expiresAt: new Date(Date.now() + 15 * 60 * 1e3)
  }).returning();
  await db.update(orders).set({ paymentStatus: "PROCESSING", updatedAt: /* @__PURE__ */ new Date() }).where(eq3(orders.id, order.id));
  return paymentRow;
}
async function confirmPayphoneTransaction(params) {
  const cfg = getPayphoneConfig();
  if (!cfg.configured) {
    throw new Error(
      "CONFIG_MISSING:PayPhone Ecuador requiere PAYPHONE_TOKEN y PAYPHONE_STORE_ID en el servidor."
    );
  }
  let order;
  let payment;
  if (params.orderNumber) {
    const [foundOrder] = await db.select().from(orders).where(eq3(orders.orderNumber, params.orderNumber)).limit(1);
    if (!foundOrder) {
      throw new Error("NOT_FOUND:Pedido no encontrado.");
    }
    order = foundOrder;
    const [foundPayment] = await db.select().from(payments).where(
      and2(
        eq3(payments.orderId, foundOrder.id),
        eq3(payments.provider, "payphone"),
        eq3(payments.providerSessionId, params.clientTransactionId)
      )
    ).limit(1);
    payment = foundPayment;
  } else {
    const [foundPayment] = await db.select().from(payments).where(
      and2(
        eq3(payments.provider, "payphone"),
        eq3(payments.providerSessionId, params.clientTransactionId)
      )
    ).orderBy(desc2(payments.createdAt)).limit(1);
    payment = foundPayment;
    if (payment) {
      const [foundOrder] = await db.select().from(orders).where(eq3(orders.id, payment.orderId)).limit(1);
      order = foundOrder;
    }
  }
  if (!payment || !order) {
    throw new Error(
      "NOT_FOUND:Transacci\xF3n de PayPhone no asociada a este pedido."
    );
  }
  if (payment.status === "APPROVED") {
    return {
      alreadyApproved: true,
      orderId: order.id,
      orderNumber: order.orderNumber
    };
  }
  const resp = await fetch(`${cfg.baseUrl}/api/button/V2/Confirm`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.token}`
    },
    body: JSON.stringify({
      id: params.id,
      clientTxId: params.clientTransactionId
    })
  });
  const rawText = await resp.text();
  let confirmJson = {};
  try {
    confirmJson = JSON.parse(rawText);
  } catch {
  }
  if (!resp.ok) {
    throw new Error(
      `PROVIDER_ERROR:${confirmJson.message || "No se pudo verificar la transacci\xF3n con PayPhone."}`
    );
  }
  if (typeof confirmJson.amount === "number" && confirmJson.amount !== payment.amountCents) {
    throw new Error(
      "VALIDATION:El monto confirmado por PayPhone no coincide con el total del pedido."
    );
  }
  const statusText = (confirmJson.transactionStatus ?? "").trim().toLowerCase();
  const isApproved = confirmJson.statusCode === 3 || statusText === "approved";
  const isCancelled = confirmJson.statusCode === 2 || statusText === "canceled" || statusText === "cancelled";
  const newStatus = isApproved ? "APPROVED" : isCancelled ? "CANCELLED" : "DECLINED";
  const outcome = await applyAuthoritativePaymentTransition({
    paymentId: payment.id,
    newStatus,
    referenceCode: String(
      confirmJson.authorizationCode || confirmJson.transactionId || params.id
    ),
    webhookEventId: `payphone_confirm_${params.id}_${confirmJson.statusCode ?? newStatus}`,
    providerStatus: confirmJson.transactionStatus || String(confirmJson.statusCode ?? newStatus),
    verifiedSignature: true,
    failureCode: isApproved ? null : String(confirmJson.statusCode ?? "PP_DECLINED"),
    failureReason: isApproved ? null : confirmJson.message || (isCancelled ? "Pago cancelado en PayPhone por el usuario." : "Transacci\xF3n rechazada por PayPhone o la entidad emisora."),
    rawPayload: rawText,
    changedBy: "payphone_v2_confirm"
  });
  return {
    ...outcome,
    orderNumber: order.orderNumber
  };
}

// src/services/orderService.ts
import crypto3 from "node:crypto";
import { and as and3, desc as desc3, eq as eq4, inArray } from "drizzle-orm";

// src/data/menu.ts
var MIN_ORDER_QUANTITY = 5;
var MAX_ITEM_QUANTITY = 200;
var OSITOS_RECUERDOS_PRODUCTS = [
  {
    id: "vela-frasco-osito-flores",
    category: "ositos-recuerdos",
    kicker: "Frasco Tapa Dorada \xB7 180 g",
    name: "Vela Osito en Frasco con Flores Secas",
    description: "Vela artesanal de cera de soya con tierno osito decorativo, coraz\xF3n en relieve y flores naturales preservadas en frasco herm\xE9tico.",
    price: 8.5,
    image: "/assets/aistudio/1797119709888_7415b594.jpg",
    imageAlt: "Dos frascos de vidrio con tapa dorada y velas de osito en tonos durazno y menta con flores preservadas",
    requiresCandleCustomization: true
  },
  {
    id: "vela-vaso-prosperidad-osito",
    category: "ositos-recuerdos",
    kicker: "Vaso Cristal Marmolado \xB7 220 g",
    name: "Vela Vaso Osito & Frase Personalizada",
    description: "Vela en vaso de vidrio curvo con base marmolada, osito arom\xE1tico, flores azules preservadas y vinil con la palabra o nombre que elijas.",
    price: 11,
    image: "/assets/aistudio/1797119691045_a678692f.jpg",
    imageAlt: "Vela en vaso curvo con efecto marmolado, osito de cera, flores azules y frase Prosperidad en vinil",
    requiresCandleCustomization: true
  },
  {
    id: "vela-recuerdo-corcho-evento",
    category: "ositos-recuerdos",
    kicker: "Edici\xF3n Eventos & Bodas \xB7 160 g",
    name: "Vela Recuerdo en Frasco Corcho",
    description: "Frasco con tap\xF3n de corcho, lazo de sat\xEDn, figuras arom\xE1ticas en capas, nombre en vinil y tarjeta impresa personalizada para tu evento.",
    price: 9.5,
    image: "/assets/aistudio/1797119981074_b962733d.jpg",
    imageAlt: "Vela recuerdo en frasco con corcho, cinta roja, nombre en vinil y tarjeta conmemorativa floral",
    requiresCandleCustomization: true
  },
  {
    id: "vela-cubo-burbuja-regalo",
    category: "ositos-recuerdos",
    kicker: "Cubo Escultural & Caja Kraft \xB7 150 g",
    name: "Vela Cubo Burbuja en Caja de Regalo",
    description: "Vela geom\xE9trica estilo burbuja elaborada con cera vegetal de quemado limpio, presentada en caja kraft con visor transparente y sello.",
    price: 6.5,
    image: "/assets/aistudio/1797119968038_1b23815f.jpg",
    imageAlt: "Vela cubo burbuja tono amarillo pastel dentro de caja kraft con ventana transparente y etiqueta superior",
    requiresCandleCustomization: true
  },
  {
    id: "vela-bautizo-osito-celeste",
    category: "ositos-recuerdos",
    kicker: "Recuerdo Bautizo & Baby Shower \xB7 170 g",
    name: "Vela Recuerdo Bautizo Osito Celeste",
    description: "Frasco con tap\xF3n de corcho, lazo dorado de sat\xEDn, osito en cera vegetal, nombre en vinil personalizado y tarjeta conmemorativa de evento.",
    price: 10,
    image: "/assets/aistudio/1797254688918_2f096877.jpg",
    imageAlt: "Vela recuerdo de bautizo en frasco con corcho, cinta dorada, osito celeste, nombre Milan en vinil y tarjeta colgante",
    requiresCandleCustomization: true
  }
];
var POSTRES_ESCULTURAS_PRODUCTS = [
  {
    id: "vela-cupcake-caramelo",
    category: "postres-esculturas",
    kicker: "Reposter\xEDa Arom\xE1tica \xB7 190 g",
    name: "Vela Cupcake Caramelo & Frambuesa",
    description: "Cupcake escult\xF3rico con base acanalada de cacao, crema batida en cera, ba\xF1o de caramelo dorado y frambuesas artesanales.",
    price: 7.5,
    image: "/assets/aistudio/1797119749282_d2b29752.jpg",
    imageAlt: "Vela en forma de cupcake con base chocolate, crema blanca, caramelo y frambuesas en cera",
    requiresCandleCustomization: true
  },
  {
    id: "vela-parfait-crema",
    category: "postres-esculturas",
    kicker: "Vaso Estriado \xB7 240 g",
    name: "Vela Parfait Crema & Chocolate",
    description: "Vaso de cristal acanalado relleno con capas de crema batida arom\xE1tica, salsa de caramelo y chocolate en cera, barquillo y frutos.",
    price: 10.5,
    image: "/assets/aistudio/1797119774013_bfa07c15.jpg",
    imageAlt: "Vela parfait en vaso estriado con crema batida, chocolate, caramelo y frambuesas",
    requiresCandleCustomization: true
  },
  {
    id: "vela-copa-berry-crumble",
    category: "postres-esculturas",
    kicker: "Copa Gourmet \xB7 260 g",
    name: "Vela Copa Berry Crumble & Vainilla",
    description: "Copa elegante con textura tipo crumble de galleta, capas cremosas de cera vegetal y topping de ar\xE1ndanos y frambuesas.",
    price: 12,
    image: "/assets/aistudio/1797119812852_ba57cd3f.jpg",
    imageAlt: "Vela artesanal en copa de vidrio simulando parfait de crumble de galleta con crema y frutos rojos",
    requiresCandleCustomization: true
  },
  {
    id: "vela-cerveza-espumosa",
    category: "postres-esculturas",
    kicker: "Cera Gel & Espuma \xB7 250 g",
    name: "Vela Cerveza Artesanal Espumosa",
    description: "Vaso cervecero con cera gel transl\xFAcida dorada de burbujas encapsuladas y corona de espuma blanca perfumada. Regalo original.",
    price: 9,
    image: "/assets/aistudio/1797119790230_c6bcb8ca.jpg",
    imageAlt: "Vela decorativa en vaso cervecero con cera gel dorada con burbujas y espuma blanca encendida",
    requiresCandleCustomization: true
  },
  {
    id: "vela-minitorta-drip",
    category: "postres-esculturas",
    kicker: "Mini Torta Esculpida \xB7 230 g",
    name: "Vela Mini Torta Drip Glaseada",
    description: "Mini pastel decorativo con efecto drip glaseado en cera, ar\xE1ndanos oscuros y frambuesas en relieve. Ideal para celebrar y regalar.",
    price: 11.5,
    image: "/assets/aistudio/1797119856909_538e82f2.jpg",
    imageAlt: "Vela mini torta rosa pastel con glaseado blanco drip, frambuesas y ar\xE1ndanos sobre plato cer\xE1mico",
    requiresCandleCustomization: true
  },
  {
    id: "vela-pastelito-toppings",
    category: "postres-esculturas",
    kicker: "Con Caja Visor Blanca \xB7 200 g",
    name: "Vela Pastelito Crema & Toppings",
    description: "Pastelito pastel coronado con crema batida en cera y figuritas dulces de colores. Lista para regalar en elegante caja con visor.",
    price: 9.5,
    image: "/assets/aistudio/1797119922244_aea9270e.jpg",
    imageAlt: "Vela pastelito rosa con crema batida y toppings coloridos junto a cajas blancas con visor transparente",
    requiresCandleCustomization: true
  }
];
var ALL_PRODUCTS = [
  ...OSITOS_RECUERDOS_PRODUCTS,
  ...POSTRES_ESCULTURAS_PRODUCTS
];

// src/services/orderService.ts
var VALID_LABEL_STYLES = /* @__PURE__ */ new Set([
  "Vinil en el envase",
  "Tarjeta colgante",
  "Sello en caja"
]);
function generateOrderNumber() {
  const now = /* @__PURE__ */ new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const rand = crypto3.randomBytes(3).toString("hex").toUpperCase();
  return `LUM-${yy}${mm}${dd}-${rand}`;
}
async function calculateOrderQuote(params) {
  await ensureSeeded();
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new Error("VALIDATION:Debes incluir al menos una vela en tu pedido.");
  }
  const hasCandleCols = await hasCandleSchemaColumns();
  const slugs = Array.from(new Set(params.items.map((i) => i.slug)));
  const dbProducts = await db.select({
    id: products.id,
    slug: products.slug,
    name: products.name,
    priceCents: products.priceCents,
    isAvailable: products.isAvailable,
    ...hasCandleCols ? { requiresCandleCustomization: products.requiresCandleCustomization } : {}
  }).from(products).where(inArray(products.slug, slugs));
  const productBySlug = new Map(dbProducts.map((p) => [p.slug, p]));
  let subtotalCents = 0;
  const resolvedItems = params.items.map((item) => {
    const prod = productBySlug.get(item.slug);
    if (!prod) {
      throw new Error(`VALIDATION:El producto "${item.slug}" no existe.`);
    }
    if (!prod.isAvailable) {
      throw new Error(
        `VALIDATION:El producto "${prod.name}" no est\xE1 disponible en este momento.`
      );
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QUANTITY) {
      throw new Error(
        `VALIDATION:Cantidad inv\xE1lida para "${prod.name}" (debe ser entre 1 y ${MAX_ITEM_QUANTITY}).`
      );
    }
    let candleAroma = null;
    let candleColor = null;
    let customLabelRequested = false;
    let customLabelText = null;
    let customLabelStyle = null;
    const requiresCandle = prod.requiresCandleCustomization ?? true;
    if (requiresCandle) {
      const aroma = item.candleAroma?.trim().slice(0, 80) || "";
      if (aroma.length < 2 || aroma.toLowerCase() === "otro") {
        throw new Error(
          `VALIDATION:Elige o escribe el aroma que deseas para "${prod.name}".`
        );
      }
      const color = item.candleColor?.trim().slice(0, 80) || "Original de la Foto";
      if (color.length < 2 || color.toLowerCase() === "otro") {
        throw new Error(
          `VALIDATION:Elige o escribe el color de cera que deseas para "${prod.name}".`
        );
      }
      candleAroma = aroma;
      candleColor = color;
      customLabelRequested = Boolean(item.customLabelRequested);
      if (customLabelRequested) {
        const labelTxt = item.customLabelText?.trim().slice(0, 120) || "";
        if (labelTxt.length < 2) {
          throw new Error(
            `VALIDATION:Escribe el texto o nombre para la etiqueta personalizada de "${prod.name}".`
          );
        }
        customLabelText = labelTxt;
        const style = item.customLabelStyle?.trim() || "Vinil en el envase";
        customLabelStyle = VALID_LABEL_STYLES.has(style) ? style : "Vinil en el envase";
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
      morochoRaisins: typeof item.morochoRaisins === "boolean" ? item.morochoRaisins : null,
      itemNotes: item.itemNotes?.trim().slice(0, 240) || null
    };
  });
  let deliveryFeeCents = 0;
  let resolvedSector = null;
  let estimatedMinutes = 15;
  if (params.deliveryMode === "domicilio") {
    const sectorName = params.deliverySector?.trim();
    if (!sectorName) {
      throw new Error(
        "VALIDATION:Selecciona un sector de entrega para calcular el costo de env\xEDo."
      );
    }
    const sectors = await db.select().from(deliverySettings).where(
      and3(
        eq4(deliverySettings.sectorName, sectorName),
        eq4(deliverySettings.isActive, true)
      )
    ).limit(1);
    const sector = sectors[0];
    if (!sector) {
      throw new Error(
        `VALIDATION:El sector "${sectorName}" no tiene cobertura activa de entrega.`
      );
    }
    resolvedSector = sector.sectorName;
    estimatedMinutes = sector.estimatedMinutes;
    const freeAt = sector.freeThresholdCents;
    deliveryFeeCents = freeAt !== null && subtotalCents >= freeAt ? 0 : sector.feeCents;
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
    estimatedMinutes
  };
}
async function createPendingOrder(input) {
  await ensureSeeded();
  const fullName = input.customer?.fullName?.trim() ?? "";
  const email = input.customer?.email?.trim().toLowerCase() ?? "";
  const phone = input.customer?.phone?.replace(/\s+/g, "").trim() ?? "";
  if (fullName.length < 3) {
    throw new Error("VALIDATION:Ingresa tu nombre y apellido completos.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("VALIDATION:Ingresa un correo electr\xF3nico v\xE1lido.");
  }
  if (phone.length < 9 || phone.length > 16) {
    throw new Error("VALIDATION:Ingresa un n\xFAmero telef\xF3nico ecuatoriano v\xE1lido.");
  }
  if (input.deliveryMode !== "retiro" && input.deliveryMode !== "domicilio") {
    throw new Error("VALIDATION:Modalidad de entrega inv\xE1lida.");
  }
  if (input.deliveryMode === "domicilio") {
    if (!input.address?.streetAddress || input.address.streetAddress.trim().length < 6) {
      throw new Error("VALIDATION:Ingresa la direcci\xF3n exacta de entrega.");
    }
  }
  const sectorToUse = input.deliveryMode === "domicilio" ? input.deliverySector || input.address?.sector : void 0;
  const quote = await calculateOrderQuote({
    items: input.items,
    deliveryMode: input.deliveryMode,
    deliverySector: sectorToUse
  });
  if (quote.totalQuantity < MIN_ORDER_QUANTITY) {
    throw new Error(
      `VALIDATION:El pedido m\xEDnimo es de ${MIN_ORDER_QUANTITY} velas en total (puedes combinar modelos, aromas y colores). Actualmente tienes ${quote.totalQuantity}.`
    );
  }
  const orderNumber = generateOrderNumber();
  const created = await db.transaction(async (tx) => {
    const [customerRow] = await tx.insert(customers).values({
      fullName,
      email,
      phone
    }).returning();
    let addressId = null;
    if (input.deliveryMode === "domicilio" && input.address) {
      const [addrRow] = await tx.insert(addresses).values({
        customerId: customerRow.id,
        streetAddress: input.address.streetAddress.trim(),
        sector: quote.deliverySector ?? input.address.sector.trim(),
        referenceNote: input.address.referenceNote?.trim() || null,
        city: input.address.city?.trim() || "Guayaquil"
      }).returning();
      addressId = addrRow.id;
    }
    const [orderRow] = await tx.insert(orders).values({
      orderNumber,
      customerId: customerRow.id,
      addressId,
      deliveryMode: input.deliveryMode,
      deliverySector: quote.deliverySector,
      operationalStatus: "PENDIENTE DE PAGO",
      paymentStatus: "PENDING",
      subtotalCents: quote.subtotalCents,
      deliveryFeeCents: quote.deliveryFeeCents,
      totalCents: quote.totalCents,
      orderNotes: input.orderNotes?.trim().slice(0, 500) || null
    }).returning();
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
          itemNotes: item.itemNotes
        };
        if (hasCandleCols) {
          return {
            ...baseItem,
            candleAroma: item.candleAroma,
            candleColor: item.candleColor,
            customLabelRequested: item.customLabelRequested,
            customLabelText: item.customLabelText,
            customLabelStyle: item.customLabelStyle
          };
        }
        const candleSummary = [
          item.candleAroma ? `Aroma: ${item.candleAroma}` : null,
          item.candleColor ? `Color: ${item.candleColor}` : null,
          item.customLabelRequested && item.customLabelText ? `Etiqueta (${item.customLabelStyle || "Vinil"}): "${item.customLabelText}"` : null
        ].filter(Boolean).join(" \xB7 ");
        return {
          ...baseItem,
          empanadaFilling: candleSummary || baseItem.empanadaFilling
        };
      })
    );
    await tx.insert(orderStatusHistory).values({
      orderId: orderRow.id,
      previousOperationalStatus: null,
      newOperationalStatus: "PENDIENTE DE PAGO",
      previousPaymentStatus: null,
      newPaymentStatus: "PENDING",
      changedBy: "system",
      reason: "Pedido creado por el cliente desde el checkout."
    });
    return { orderRow, customerRow };
  });
  const [settings] = await db.select().from(commercialSettings).limit(1);
  const itemsSummary = quote.items.map((i) => {
    const parts = [
      i.candleAroma ? `Aroma: ${i.candleAroma}` : null,
      i.candleColor ? `Color: ${i.candleColor}` : null,
      i.customLabelRequested && i.customLabelText ? `Etiqueta: "${i.customLabelText}"` : null
    ].filter(Boolean);
    return `${i.quantity}x ${i.productName}${parts.length > 0 ? ` (${parts.join(" \xB7 ")})` : ""}`;
  }).join(", ");
  await dispatchOrderNotifications({
    orderId: created.orderRow.id,
    orderNumber: created.orderRow.orderNumber,
    eventType: "ORDER_RECEIVED",
    customerName: created.customerRow.fullName,
    customerEmail: created.customerRow.email,
    customerPhone: created.customerRow.phone,
    businessWhatsapp: settings?.whatsappBusinessPhone ?? "593989953401",
    totalCents: created.orderRow.totalCents,
    paymentStatus: created.orderRow.paymentStatus,
    operationalStatus: created.orderRow.operationalStatus,
    deliveryMode: created.orderRow.deliveryMode,
    itemsSummary
  });
  return getOrderReceiptByNumber(created.orderRow.orderNumber);
}
async function getOrderReceiptByNumber(orderNumber) {
  await ensureSeeded();
  const orderRows = await db.select().from(orders).where(eq4(orders.orderNumber, orderNumber.trim())).limit(1);
  const order = orderRows[0];
  if (!order) return null;
  const [customer] = await db.select().from(customers).where(eq4(customers.id, order.customerId)).limit(1);
  const address = order.addressId ? (await db.select().from(addresses).where(eq4(addresses.id, order.addressId)).limit(1))[0] ?? null : null;
  const hasCandleCols = await hasCandleSchemaColumns();
  const rawItems = await db.select({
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
    ...hasCandleCols ? {
      candleAroma: orderItems.candleAroma,
      candleColor: orderItems.candleColor,
      customLabelRequested: orderItems.customLabelRequested,
      customLabelText: orderItems.customLabelText,
      customLabelStyle: orderItems.customLabelStyle
    } : {}
  }).from(orderItems).where(eq4(orderItems.orderId, order.id));
  const items = rawItems.map((it) => ({
    ...it,
    candleAroma: it.candleAroma ?? null,
    candleColor: it.candleColor ?? null,
    customLabelRequested: it.customLabelRequested ?? null,
    customLabelText: it.customLabelText ?? null,
    customLabelStyle: it.customLabelStyle ?? null
  }));
  const paymentAttempts = await db.select({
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
    createdAt: payments.createdAt
  }).from(payments).where(eq4(payments.orderId, order.id)).orderBy(desc3(payments.createdAt));
  const [settings] = await db.select().from(commercialSettings).limit(1);
  const latestPayment = paymentAttempts[0] ?? null;
  const approvedPayment = paymentAttempts.find((p) => p.status === "APPROVED") ?? null;
  return {
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      deliveryMode: order.deliveryMode,
      deliverySector: order.deliverySector,
      operationalStatus: order.operationalStatus,
      paymentStatus: order.paymentStatus,
      isPaid: order.paymentStatus === "APPROVED",
      subtotalCents: order.subtotalCents,
      deliveryFeeCents: order.deliveryFeeCents,
      totalCents: order.totalCents,
      orderNotes: order.orderNotes,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    },
    customer: customer ? {
      fullName: customer.fullName,
      email: customer.email,
      phone: customer.phone
    } : null,
    address: address ? {
      streetAddress: address.streetAddress,
      sector: address.sector,
      referenceNote: address.referenceNote,
      city: address.city
    } : null,
    items,
    latestPayment,
    approvedPayment,
    paymentAttempts,
    storePickup: {
      storeName: settings?.storeName ?? "Lumina Velas",
      storeAddress: settings?.storeAddress ?? "Av. Pedro Vicente Maldonado y puente de Guajalo",
      pickupInstructions: settings?.pickupInstructions ?? "Presenta tu n\xFAmero de pedido al retirar en taller.",
      whatsappBusinessPhone: settings?.whatsappBusinessPhone ?? "593989953401"
    }
  };
}
async function cancelCustomerOrder(params) {
  await ensureSeeded();
  const [order] = await db.select().from(orders).where(eq4(orders.orderNumber, params.orderNumber.trim())).limit(1);
  if (!order) {
    throw new Error("NOT_FOUND:Pedido no encontrado.");
  }
  if (order.operationalStatus === "CANCELADO") {
    throw new Error("CONFLICT:Este pedido ya fue cancelado anteriormente.");
  }
  if (order.operationalStatus !== "PENDIENTE DE PAGO" && order.operationalStatus !== "PAGADO") {
    throw new Error(
      `CONFLICT:El pedido ya est\xE1 en estado "${order.operationalStatus}" y no puede cancelarse en l\xEDnea. Cont\xE1ctanos por WhatsApp.`
    );
  }
  const nextPaymentStatus = order.paymentStatus === "APPROVED" ? "APPROVED" : "CANCELLED";
  await db.transaction(async (tx) => {
    await tx.update(orders).set({
      operationalStatus: "CANCELADO",
      paymentStatus: nextPaymentStatus,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq4(orders.id, order.id));
    await tx.update(payments).set({
      status: "CANCELLED",
      failureReason: params.reason?.trim() || "Pedido cancelado por el cliente",
      updatedAt: /* @__PURE__ */ new Date()
    }).where(
      and3(
        eq4(payments.orderId, order.id),
        inArray(payments.status, ["PENDING", "PROCESSING"])
      )
    );
    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      previousOperationalStatus: order.operationalStatus,
      newOperationalStatus: "CANCELADO",
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: nextPaymentStatus,
      changedBy: "customer",
      reason: params.reason?.trim() || "Cancelado por el cliente"
    });
  });
  return getOrderReceiptByNumber(order.orderNumber);
}
async function updateCustomerOrderBeforePayment(params) {
  await ensureSeeded();
  const [order] = await db.select().from(orders).where(eq4(orders.orderNumber, params.orderNumber.trim())).limit(1);
  if (!order) {
    throw new Error("NOT_FOUND:Pedido no encontrado.");
  }
  if (order.operationalStatus !== "PENDIENTE DE PAGO" || order.paymentStatus === "APPROVED") {
    throw new Error(
      "CONFLICT:Solo se pueden modificar pedidos que a\xFAn est\xE1n pendientes de pago."
    );
  }
  let nextDeliveryMode = order.deliveryMode;
  let nextDeliverySector = order.deliverySector;
  let nextDeliveryFeeCents = order.deliveryFeeCents;
  let nextTotalCents = order.totalCents;
  let nextAddressId = order.addressId;
  if (params.deliveryMode === "retiro") {
    nextDeliveryMode = "retiro";
    nextDeliverySector = null;
    nextDeliveryFeeCents = 0;
    nextTotalCents = order.subtotalCents;
  } else if (params.deliveryMode === "domicilio") {
    const sectorName = params.deliverySector?.trim() || params.address?.sector?.trim() || order.deliverySector || "";
    if (!sectorName) {
      throw new Error("VALIDATION:Selecciona un sector de entrega v\xE1lido.");
    }
    const [sector] = await db.select().from(deliverySettings).where(
      and3(
        eq4(deliverySettings.sectorName, sectorName),
        eq4(deliverySettings.isActive, true)
      )
    ).limit(1);
    if (!sector) {
      throw new Error(
        `VALIDATION:El sector "${sectorName}" no tiene cobertura activa.`
      );
    }
    if (params.address?.streetAddress && params.address.streetAddress.trim().length >= 6) {
      const [addrRow] = await db.insert(addresses).values({
        customerId: order.customerId,
        streetAddress: params.address.streetAddress.trim(),
        sector: sector.sectorName,
        referenceNote: params.address.referenceNote?.trim() || null,
        city: params.address.city?.trim() || "Guayaquil"
      }).returning();
      nextAddressId = addrRow.id;
    } else if (!order.addressId) {
      throw new Error(
        "VALIDATION:Ingresa la direcci\xF3n exacta para entrega a domicilio."
      );
    }
    nextDeliveryMode = "domicilio";
    nextDeliverySector = sector.sectorName;
    const freeAt = sector.freeThresholdCents;
    nextDeliveryFeeCents = freeAt !== null && order.subtotalCents >= freeAt ? 0 : sector.feeCents;
    nextTotalCents = order.subtotalCents + nextDeliveryFeeCents;
  }
  await db.transaction(async (tx) => {
    if (params.customerPhone !== void 0) {
      const cleanPhone = params.customerPhone.replace(/\s+/g, "").trim();
      if (cleanPhone.length < 9 || cleanPhone.length > 16) {
        throw new Error(
          "VALIDATION:Ingresa un n\xFAmero telef\xF3nico ecuatoriano v\xE1lido."
        );
      }
      await tx.update(customers).set({ phone: cleanPhone }).where(eq4(customers.id, order.customerId));
    }
    await tx.update(orders).set({
      deliveryMode: nextDeliveryMode,
      deliverySector: nextDeliverySector,
      deliveryFeeCents: nextDeliveryFeeCents,
      totalCents: nextTotalCents,
      addressId: nextAddressId,
      orderNotes: params.orderNotes !== void 0 ? params.orderNotes.trim().slice(0, 500) || null : order.orderNotes,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq4(orders.id, order.id));
    if (nextTotalCents !== order.totalCents) {
      await tx.update(payments).set({
        amountCents: nextTotalCents,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(
        and3(eq4(payments.orderId, order.id), eq4(payments.status, "PENDING"))
      );
    }
  });
  return getOrderReceiptByNumber(order.orderNumber);
}

// src/routes/publicRoutes.ts
var publicRoutes = Router();
function resolveAppUrl(req) {
  const isInternalPreview = (url) => /^https?:\/\/ais-(dev|pre)-/i.test(url);
  const configured = process.env["APP_URL"]?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !isInternalPreview(configured)) {
    return configured.replace(/\/+$/, "");
  }
  const vercelProd = process.env["VERCEL_PROJECT_PRODUCTION_URL"]?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }
  const vercelUrl = process.env["VERCEL_URL"]?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }
  const host = req.get("host")?.trim();
  if (host) {
    const candidate = `${req.protocol}://${host}`.replace(/\/+$/, "");
    if (!isInternalPreview(candidate)) {
      return candidate;
    }
  }
  return "https://luminus-velas.vercel.app";
}
function handleError(res, err) {
  const msg = err instanceof Error ? err.message : "Error interno del servidor";
  if (msg.startsWith("VALIDATION:")) {
    return res.status(400).json({ error: msg.slice("VALIDATION:".length) });
  }
  if (msg.startsWith("NOT_FOUND:")) {
    return res.status(404).json({ error: msg.slice("NOT_FOUND:".length) });
  }
  if (msg.startsWith("CONFLICT:")) {
    return res.status(409).json({ error: msg.slice("CONFLICT:".length) });
  }
  if (msg.startsWith("CONFIG_MISSING:")) {
    return res.status(503).json({
      code: "PAYMENT_NOT_CONFIGURED",
      error: msg.slice("CONFIG_MISSING:".length)
    });
  }
  if (msg.startsWith("PROVIDER_ERROR:")) {
    return res.status(502).json({
      code: "PAYMENT_PROVIDER_ERROR",
      error: msg.slice("PROVIDER_ERROR:".length)
    });
  }
  console.error("Public API error:", err);
  return res.status(500).json({ error: "Ocurri\xF3 un error al procesar la solicitud." });
}
publicRoutes.get("/catalog", async (_req, res) => {
  try {
    await ensureSeeded();
    const hasCandleCols = await hasCandleSchemaColumns();
    const [allCats, allProds, settingsRows, sectors, banks] = await Promise.all([
      db.select().from(categories).orderBy(asc(categories.sortOrder)),
      db.select({
        id: products.id,
        slug: products.slug,
        categoryId: products.categoryId,
        kicker: products.kicker,
        name: products.name,
        description: products.description,
        priceCents: products.priceCents,
        image: products.image,
        imageAlt: products.imageAlt,
        requiresEmpanadaFilling: products.requiresEmpanadaFilling,
        hasMorochoOptions: products.hasMorochoOptions,
        isAvailable: products.isAvailable,
        updatedAt: products.updatedAt,
        ...hasCandleCols ? { requiresCandleCustomization: products.requiresCandleCustomization } : {}
      }).from(products).orderBy(asc(products.id)),
      db.select({
        storeName: commercialSettings.storeName,
        storeAddress: commercialSettings.storeAddress,
        pickupInstructions: commercialSettings.pickupInstructions,
        whatsappBusinessPhone: commercialSettings.whatsappBusinessPhone,
        taxRatePercent: commercialSettings.taxRatePercent
      }).from(commercialSettings).limit(1),
      db.select().from(deliverySettings).where(eq5(deliverySettings.isActive, true)).orderBy(asc(deliverySettings.id)),
      db.select().from(bankAccounts).where(eq5(bankAccounts.isActive, true)).orderBy(asc(bankAccounts.id))
    ]);
    const candleCategorySlugs = /* @__PURE__ */ new Set(["ositos-recuerdos", "postres-esculturas"]);
    const cats = allCats.filter((c) => candleCategorySlugs.has(c.slug));
    const candleCatIds = new Set(cats.map((c) => c.id));
    const prods = allProds.filter((p) => candleCatIds.has(p.categoryId)).map((p) => ({
      ...p,
      requiresCandleCustomization: p.requiresCandleCustomization ?? true
    }));
    res.setHeader("Cache-Control", "no-store");
    res.json({
      categories: cats,
      products: prods,
      store: settingsRows[0] ?? null,
      deliverySectors: sectors,
      bankAccounts: banks,
      paymentConfig: getPublicPaymentConfig()
    });
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/orders/quote", async (req, res) => {
  try {
    const quote = await calculateOrderQuote({
      items: req.body?.items ?? [],
      deliveryMode: req.body?.deliveryMode,
      deliverySector: req.body?.deliverySector
    });
    res.json(quote);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/orders", async (req, res) => {
  try {
    const receipt = await createPendingOrder(req.body);
    res.status(201).json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.get("/orders/:orderNumber", async (req, res) => {
  try {
    const orderNumber = req.params.orderNumber;
    const receipt = await getOrderReceiptByNumber(orderNumber);
    if (!receipt) {
      res.status(404).json({ error: "Pedido no encontrado." });
      return;
    }
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/orders/:orderNumber/cancel", async (req, res) => {
  try {
    const receipt = await cancelCustomerOrder({
      orderNumber: req.params.orderNumber,
      reason: typeof req.body?.reason === "string" ? req.body.reason : void 0
    });
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.patch("/orders/:orderNumber", async (req, res) => {
  try {
    const receipt = await updateCustomerOrderBeforePayment({
      orderNumber: req.params.orderNumber,
      orderNotes: typeof req.body?.orderNotes === "string" ? req.body.orderNotes : void 0,
      customerPhone: typeof req.body?.customerPhone === "string" ? req.body.customerPhone : void 0,
      deliveryMode: req.body?.deliveryMode,
      deliverySector: req.body?.deliverySector,
      address: req.body?.address
    });
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/payments/payphone/box-config", async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? "").trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? "").trim();
    const documentId = String(req.body?.documentId ?? "").trim();
    if (!orderNumber || !idempotencyKey || !documentId) {
      res.status(400).json({
        error: "Se requiere orderNumber, idempotencyKey y c\xE9dula/RUC/pasaporte del titular."
      });
      return;
    }
    const appUrl = resolveAppUrl(req);
    const config = await createPayphoneBoxSession({
      orderNumber,
      idempotencyKey,
      documentId,
      appUrl
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(config);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/payments/payphone/session", async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? "").trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? "").trim();
    if (!orderNumber || !idempotencyKey) {
      res.status(400).json({
        error: "Se requiere orderNumber e idempotencyKey."
      });
      return;
    }
    const appUrl = resolveAppUrl(req);
    const payment = await createPayphoneSession({
      orderNumber,
      idempotencyKey,
      appUrl
    });
    res.json({
      paymentId: payment.id,
      status: payment.status,
      clientTransactionId: payment.providerSessionId,
      checkoutUrl: payment.providerCheckoutUrl
    });
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/payments/payphone/confirm", async (req, res) => {
  try {
    const rawOrderNumber = typeof req.body?.orderNumber === "string" ? req.body.orderNumber.trim() : "";
    const id = Number(req.body?.id);
    const clientTransactionId = String(
      req.body?.clientTransactionId ?? ""
    ).trim();
    if (!Number.isInteger(id) || id <= 0 || !clientTransactionId) {
      res.status(400).json({
        error: "Se requiere id num\xE9rico de PayPhone y clientTransactionId."
      });
      return;
    }
    const outcome = await confirmPayphoneTransaction({
      orderNumber: rawOrderNumber || void 0,
      id,
      clientTransactionId
    });
    const receipt = await getOrderReceiptByNumber(
      outcome.orderNumber || rawOrderNumber
    );
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/payments/direct-transfer", async (req, res) => {
  try {
    await ensureSeeded();
    const orderNumber = String(req.body?.orderNumber ?? "").trim();
    const bankName = String(req.body?.bankName ?? "").trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? "").trim();
    const customerTransferRef = typeof req.body?.customerTransferRef === "string" ? req.body.customerTransferRef.trim().slice(0, 64) : void 0;
    const activeBanks = await db.select({ bankName: bankAccounts.bankName, code: bankAccounts.code }).from(bankAccounts).where(eq5(bankAccounts.isActive, true));
    const allowedBankNames = /* @__PURE__ */ new Set([
      "Banco Pichincha",
      "Banco Guayaquil",
      "Deuna! (Banco Pichincha)",
      ...activeBanks.map((b) => b.bankName.trim())
    ]);
    if (!orderNumber || !idempotencyKey || !allowedBankNames.has(bankName)) {
      res.status(400).json({
        error: "Selecciona una cuenta bancaria habilitada (Pichincha, Guayaquil o Deuna!) e incluye idempotencyKey."
      });
      return;
    }
    const payment = await registerPendingDirectTransfer({
      orderNumber,
      bankName,
      idempotencyKey,
      customerTransferRef
    });
    res.status(201).json(payment);
  } catch (err) {
    handleError(res, err);
  }
});
publicRoutes.post("/payments/cash-on-delivery", async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? "").trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? "").trim();
    if (!orderNumber || !idempotencyKey) {
      res.status(400).json({ error: "Se requiere orderNumber e idempotencyKey." });
      return;
    }
    const payment = await registerCashOnDelivery({
      orderNumber,
      idempotencyKey
    });
    res.status(201).json(payment);
  } catch (err) {
    handleError(res, err);
  }
});

// src/routes/adminRoutes.ts
import { Router as Router2 } from "express";
import { and as and4, asc as asc2, desc as desc4, eq as eq7, gte, ilike, inArray as inArray2, lte, or } from "drizzle-orm";

// src/middleware/auth.ts
import crypto4 from "node:crypto";
import { eq as eq6 } from "drizzle-orm";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "peaceful-timer-mc43l",
  appId: "1:347477931894:web:15b3a47b8f4fe2a509ec57",
  apiKey: "AIzaSyBxDtaLQbCRXqGZ8SXyA6im1GZj8sL80u4",
  authDomain: "peaceful-timer-mc43l.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-albacoraenceboll-86f2565c-9680-47d1-af49-4f5c0057dd7d",
  storageBucket: "peaceful-timer-mc43l.firebasestorage.app",
  messagingSenderId: "347477931894",
  measurementId: "",
  oAuthClientId: "347477931894-8homlbqjo5lob044m5e8ov2lb2hb8d8h.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
var cachedAuth = null;
async function getAdminAuth() {
  if (cachedAuth) return cachedAuth;
  const [{ initializeApp, getApps, getApp }, { getAuth }] = await Promise.all([
    import("firebase-admin/app"),
    import("firebase-admin/auth")
  ]);
  const adminApp = getApps().length ? getApp() : initializeApp({
    projectId: firebase_applet_config_default.projectId
  });
  cachedAuth = getAuth(adminApp);
  return cachedAuth;
}

// src/middleware/auth.ts
function deriveFallbackSigningSecret(adminPasswordHash) {
  return crypto4.createHmac("sha256", `${firebase_applet_config_default.projectId}:${firebase_applet_config_default.appId}`).update(`lumina-admin-session-v1:${adminPasswordHash}`).digest("hex");
}
function getConfiguredEnvSecret() {
  const configured = process.env["ADMIN_AUTH_SECRET"]?.trim();
  return configured && configured.length > 0 ? configured : null;
}
function hashPasswordScrypt(password) {
  const salt = crypto4.randomBytes(16).toString("hex");
  const derived = crypto4.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPasswordScrypt(password, stored) {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto4.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return crypto4.timingSafeEqual(derived, expectedBuf);
}
function verifyConfiguredAdminSecret(candidate) {
  const secret = getConfiguredEnvSecret();
  if (!secret) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto4.timingSafeEqual(a, b);
}
function signAdminSessionToken(email, adminPasswordHash) {
  const envSecret = getConfiguredEnvSecret();
  const signingKey = envSecret ? envSecret : adminPasswordHash ? deriveFallbackSigningSecret(adminPasswordHash) : deriveFallbackSigningSecret("unclaimed-fallback");
  const exp = Date.now() + 8 * 60 * 60 * 1e3;
  const payload = Buffer.from(JSON.stringify({ email, exp })).toString(
    "base64url"
  );
  const sig = crypto4.createHmac("sha256", signingKey).update(payload).digest("base64url");
  return `adm.${payload}.${sig}`;
}
async function verifyAdminSessionToken(token) {
  if (!token.startsWith("adm.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  let signingKey = getConfiguredEnvSecret();
  if (!signingKey) {
    const rows = await db.select({ adminPasswordHash: commercialSettings.adminPasswordHash }).from(commercialSettings).limit(1);
    const hash = rows[0]?.adminPasswordHash;
    if (!hash) return null;
    signingKey = deriveFallbackSigningSecret(hash);
  }
  const expectedSig = crypto4.createHmac("sha256", signingKey).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto4.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );
    if (!parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { email: parsed.email };
  } catch {
    return null;
  }
}
async function getAdminAuthStatus() {
  const hasEnvSecret = Boolean(getConfiguredEnvSecret());
  const rows = await db.select({
    adminClaimed: commercialSettings.adminClaimed,
    adminPasswordHash: commercialSettings.adminPasswordHash
  }).from(commercialSettings).limit(1);
  const row = rows[0];
  return {
    hasEnvSecret,
    adminClaimed: Boolean(row?.adminClaimed && row?.adminPasswordHash)
  };
}
var requireAdmin = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Se requiere autenticaci\xF3n administrativa." });
    return;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Token de acceso vac\xEDo." });
    return;
  }
  try {
    const localSession = await verifyAdminSessionToken(token);
    if (localSession) {
      req.admin = { type: "passcode", email: localSession.email };
      next();
      return;
    }
  } catch (err) {
    console.error("Local admin session check failed:", err);
  }
  try {
    const adminAuth = await getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? "").toLowerCase();
    if (!email) {
      res.status(403).json({ error: "La cuenta no tiene correo verificado." });
      return;
    }
    const [userRow] = await db.insert(users).values({
      uid: decoded.uid,
      email,
      fullName: decoded.name ?? null,
      role: "customer"
    }).onConflictDoUpdate({
      target: users.uid,
      set: { email, fullName: decoded.name ?? null }
    }).returning();
    const envAdminEmail = (process.env["ADMIN_EMAIL"] ?? "jostyn.tenorio10@gmail.com").trim().toLowerCase();
    const adminRows = await db.select().from(admins).where(eq6(admins.email, email)).limit(1);
    const isAuthorizedAdmin = (adminRows[0]?.isActive ?? false) || email === envAdminEmail;
    if (!isAuthorizedAdmin) {
      res.status(403).json({
        error: "Tu cuenta no tiene permisos de administrador en Lumina Velas."
      });
      return;
    }
    if (adminRows.length === 0) {
      await db.insert(admins).values({
        userId: userRow.id,
        email,
        isActive: true
      }).onConflictDoNothing();
    }
    req.admin = { type: "firebase", email, uid: decoded.uid };
    next();
  } catch (error) {
    console.error("Admin verification failed:", error);
    res.status(401).json({ error: "Sesi\xF3n inv\xE1lida o expirada." });
  }
};

// src/routes/adminRoutes.ts
var adminRoutes = Router2();
var OPERATIONAL_STATUSES = [
  "PENDIENTE DE PAGO",
  "PAGADO",
  "PREPARANDO",
  "LISTO PARA RETIRAR",
  "EN CAMINO",
  "ENTREGADO",
  "CANCELADO"
];
adminRoutes.get("/auth/status", async (_req, res) => {
  try {
    await ensureCommercialSettingsRow();
    const status = await getAdminAuthStatus();
    res.json(status);
  } catch (err) {
    console.error("Admin auth status error:", err);
    res.status(500).json({ error: "Error al consultar estado administrativo." });
  }
});
adminRoutes.post("/auth/claim", async (req, res) => {
  try {
    await ensureCommercialSettingsRow();
    const status = await getAdminAuthStatus();
    if (status.hasEnvSecret) {
      res.status(409).json({
        error: "El acceso administrativo ya est\xE1 protegido por ADMIN_AUTH_SECRET."
      });
      return;
    }
    if (status.adminClaimed) {
      res.status(409).json({
        error: "La contrase\xF1a administrativa inicial ya fue configurada."
      });
      return;
    }
    const password = String(req.body?.password ?? "");
    if (password.length < 8) {
      res.status(400).json({
        error: "La contrase\xF1a administrativa debe tener al menos 8 caracteres."
      });
      return;
    }
    const passwordHash = hashPasswordScrypt(password);
    const [settings] = await db.select({ id: commercialSettings.id }).from(commercialSettings).limit(1);
    if (!settings) {
      res.status(500).json({ error: "Configuraci\xF3n comercial no inicializada." });
      return;
    }
    await db.update(commercialSettings).set({
      adminPasswordHash: passwordHash,
      adminClaimed: true,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq7(commercialSettings.id, settings.id));
    const token = signAdminSessionToken("admin@luminavelas.ec", passwordHash);
    res.status(201).json({ token, email: "admin@luminavelas.ec" });
  } catch (err) {
    console.error("Admin claim error:", err);
    res.status(500).json({ error: "No se pudo configurar la clave administrativa." });
  }
});
adminRoutes.post("/auth/login", async (req, res) => {
  try {
    await ensureCommercialSettingsRow();
    const password = String(req.body?.password ?? "");
    if (!password) {
      res.status(400).json({ error: "Ingresa tu clave administrativa." });
      return;
    }
    const status = await getAdminAuthStatus();
    if (status.hasEnvSecret) {
      if (!verifyConfiguredAdminSecret(password)) {
        res.status(401).json({ error: "Clave administrativa incorrecta." });
        return;
      }
      const token2 = signAdminSessionToken("admin@luminavelas.ec");
      res.json({ token: token2, email: "admin@luminavelas.ec" });
      return;
    }
    if (!status.adminClaimed) {
      res.status(409).json({
        error: "Primero configura una contrase\xF1a inicial de administrador."
      });
      return;
    }
    const [settings] = await db.select({
      adminPasswordHash: commercialSettings.adminPasswordHash
    }).from(commercialSettings).limit(1);
    if (!settings?.adminPasswordHash || !verifyPasswordScrypt(password, settings.adminPasswordHash)) {
      res.status(401).json({ error: "Clave administrativa incorrecta." });
      return;
    }
    const token = signAdminSessionToken(
      "admin@luminavelas.ec",
      settings.adminPasswordHash
    );
    res.json({ token, email: "admin@luminavelas.ec" });
  } catch (err) {
    console.error("Admin login error:", err);
    res.status(500).json({ error: "Error al iniciar sesi\xF3n administrativa." });
  }
});
adminRoutes.get("/auth/me", requireAdmin, (req, res) => {
  res.json({ admin: req.admin });
});
adminRoutes.get("/orders", requireAdmin, async (req, res) => {
  try {
    await ensureSeeded().catch((err) => {
      console.error("Non-fatal ensureSeeded error in /admin/orders:", err);
    });
    const hasCandleCols = await hasCandleSchemaColumns();
    const q = String(req.query["q"] ?? "").trim();
    const paymentStatus = String(req.query["paymentStatus"] ?? "").trim();
    const operationalStatus = String(req.query["operationalStatus"] ?? "").trim();
    const paymentMethod = String(req.query["paymentMethod"] ?? "").trim();
    const dateFrom = String(req.query["dateFrom"] ?? "").trim();
    const dateTo = String(req.query["dateTo"] ?? "").trim();
    const conditions = [];
    if (paymentStatus) {
      conditions.push(eq7(orders.paymentStatus, paymentStatus));
    }
    if (operationalStatus) {
      conditions.push(eq7(orders.operationalStatus, operationalStatus));
    }
    if (dateFrom) {
      const fromDate = /* @__PURE__ */ new Date(`${dateFrom}T00:00:00.000Z`);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(orders.createdAt, fromDate));
      }
    }
    if (dateTo) {
      const toDate = /* @__PURE__ */ new Date(`${dateTo}T23:59:59.999Z`);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(orders.createdAt, toDate));
      }
    }
    const orderRows = await db.select({
      order: orders,
      customer: customers,
      address: addresses
    }).from(orders).innerJoin(customers, eq7(orders.customerId, customers.id)).leftJoin(addresses, eq7(orders.addressId, addresses.id)).where(
      conditions.length > 0 ? q ? and4(
        ...conditions,
        or(
          ilike(orders.orderNumber, `%${q}%`),
          ilike(customers.fullName, `%${q}%`),
          ilike(customers.email, `%${q}%`),
          ilike(customers.phone, `%${q}%`)
        )
      ) : and4(...conditions) : q ? or(
        ilike(orders.orderNumber, `%${q}%`),
        ilike(customers.fullName, `%${q}%`),
        ilike(customers.email, `%${q}%`),
        ilike(customers.phone, `%${q}%`)
      ) : void 0
    ).orderBy(desc4(orders.createdAt)).limit(100);
    const enriched = await Promise.all(
      orderRows.map(async (row) => {
        const [rawItems, paymentList, history] = await Promise.all([
          db.select({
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
            ...hasCandleCols ? {
              candleAroma: orderItems.candleAroma,
              candleColor: orderItems.candleColor,
              customLabelRequested: orderItems.customLabelRequested,
              customLabelText: orderItems.customLabelText,
              customLabelStyle: orderItems.customLabelStyle
            } : {}
          }).from(orderItems).where(eq7(orderItems.orderId, row.order.id)),
          db.select().from(payments).where(eq7(payments.orderId, row.order.id)).orderBy(desc4(payments.createdAt)),
          db.select().from(orderStatusHistory).where(eq7(orderStatusHistory.orderId, row.order.id)).orderBy(desc4(orderStatusHistory.createdAt))
        ]);
        const items = rawItems.map((it) => ({
          ...it,
          candleAroma: it.candleAroma ?? null,
          candleColor: it.candleColor ?? null,
          customLabelRequested: it.customLabelRequested ?? null,
          customLabelText: it.customLabelText ?? null,
          customLabelStyle: it.customLabelStyle ?? null
        }));
        return {
          ...row.order,
          customer: row.customer,
          address: row.address,
          items,
          payments: paymentList,
          latestPayment: paymentList[0] ?? null,
          history
        };
      })
    );
    const filtered = paymentMethod ? enriched.filter(
      (o) => o.latestPayment?.paymentMethod === paymentMethod || o.latestPayment?.provider === paymentMethod
    ) : enriched;
    res.json({ orders: filtered });
  } catch (err) {
    console.error("Admin orders error:", err);
    res.status(500).json({ error: "No se pudieron consultar los pedidos." });
  }
});
adminRoutes.get("/orders/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "ID de pedido inv\xE1lido." });
      return;
    }
    const [orderRow] = await db.select().from(orders).where(eq7(orders.id, id)).limit(1);
    if (!orderRow) {
      res.status(404).json({ error: "Pedido no encontrado." });
      return;
    }
    const hasCandleCols = await hasCandleSchemaColumns();
    const [customer, address, rawItems, paymentList, refs, history, notifications] = await Promise.all([
      db.select().from(customers).where(eq7(customers.id, orderRow.customerId)).limit(1),
      orderRow.addressId ? db.select().from(addresses).where(eq7(addresses.id, orderRow.addressId)).limit(1) : Promise.resolve([]),
      db.select({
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
        ...hasCandleCols ? {
          candleAroma: orderItems.candleAroma,
          candleColor: orderItems.candleColor,
          customLabelRequested: orderItems.customLabelRequested,
          customLabelText: orderItems.customLabelText,
          customLabelStyle: orderItems.customLabelStyle
        } : {}
      }).from(orderItems).where(eq7(orderItems.orderId, orderRow.id)),
      db.select().from(payments).where(eq7(payments.orderId, orderRow.id)).orderBy(desc4(payments.createdAt)),
      db.select().from(transactionReferences).where(eq7(transactionReferences.orderId, orderRow.id)).orderBy(desc4(transactionReferences.createdAt)),
      db.select().from(orderStatusHistory).where(eq7(orderStatusHistory.orderId, orderRow.id)).orderBy(desc4(orderStatusHistory.createdAt)),
      db.select().from(notificationLogs).where(eq7(notificationLogs.orderId, orderRow.id)).orderBy(desc4(notificationLogs.createdAt))
    ]);
    const items = rawItems.map((it) => ({
      ...it,
      candleAroma: it.candleAroma ?? null,
      candleColor: it.candleColor ?? null,
      customLabelRequested: it.customLabelRequested ?? null,
      customLabelText: it.customLabelText ?? null,
      customLabelStyle: it.customLabelStyle ?? null
    }));
    res.json({
      order: orderRow,
      customer: customer[0] ?? null,
      address: address[0] ?? null,
      items,
      payments: paymentList,
      transactionReferences: refs,
      history,
      notifications
    });
  } catch (err) {
    console.error("Admin order detail error:", err);
    res.status(500).json({ error: "Error al consultar el detalle del pedido." });
  }
});
adminRoutes.patch("/orders/:id/status", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = String(req.body?.operationalStatus ?? "").trim();
    const reason = String(req.body?.reason ?? "").trim();
    if (req.body?.paymentStatus !== void 0) {
      res.status(403).json({
        error: "El administrador no puede modificar el estado financiero del pago manualmente. Solo la confirmaci\xF3n bancaria oficial autoriza un pago."
      });
      return;
    }
    if (!Number.isInteger(id) || !OPERATIONAL_STATUSES.includes(
      nextStatus
    )) {
      res.status(400).json({ error: "Estado operativo inv\xE1lido." });
      return;
    }
    const [order] = await db.select().from(orders).where(eq7(orders.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Pedido no encontrado." });
      return;
    }
    const requiresPaid = nextStatus !== "PENDIENTE DE PAGO" && nextStatus !== "CANCELADO";
    if (requiresPaid && order.paymentStatus !== "APPROVED") {
      res.status(409).json({
        error: "No se puede avanzar un pedido a preparaci\xF3n o entrega sin confirmaci\xF3n bancaria aprobada (paymentStatus = APPROVED)."
      });
      return;
    }
    const [updated] = await db.update(orders).set({ operationalStatus: nextStatus, updatedAt: /* @__PURE__ */ new Date() }).where(eq7(orders.id, id)).returning();
    await db.insert(orderStatusHistory).values({
      orderId: id,
      previousOperationalStatus: order.operationalStatus,
      newOperationalStatus: nextStatus,
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: order.paymentStatus,
      changedBy: `admin:${req.admin?.email ?? "staff"}`,
      reason: reason || `Actualizaci\xF3n operativa a ${nextStatus}`
    });
    const eventMap = {
      PREPARANDO: "ORDER_PREPARING",
      "LISTO PARA RETIRAR": "ORDER_READY_FOR_PICKUP",
      "EN CAMINO": "ORDER_ON_THE_WAY",
      ENTREGADO: "ORDER_DELIVERED"
    };
    const eventType = eventMap[nextStatus];
    if (eventType) {
      const hasCandleCols = await hasCandleSchemaColumns();
      const [customer] = await db.select().from(customers).where(eq7(customers.id, order.customerId)).limit(1);
      const items = await db.select({
        quantity: orderItems.quantity,
        productName: orderItems.productName,
        empanadaFilling: orderItems.empanadaFilling,
        ...hasCandleCols ? {
          candleAroma: orderItems.candleAroma,
          candleColor: orderItems.candleColor,
          customLabelRequested: orderItems.customLabelRequested,
          customLabelText: orderItems.customLabelText
        } : {}
      }).from(orderItems).where(eq7(orderItems.orderId, order.id));
      const [settings] = await db.select().from(commercialSettings).limit(1);
      await dispatchOrderNotifications({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType,
        customerName: customer?.fullName ?? "Cliente",
        customerEmail: customer?.email ?? "",
        customerPhone: customer?.phone ?? "",
        businessWhatsapp: settings?.whatsappBusinessPhone ?? "593989953401",
        totalCents: order.totalCents,
        paymentStatus: order.paymentStatus,
        operationalStatus: nextStatus,
        deliveryMode: order.deliveryMode,
        itemsSummary: items.map((i) => {
          const c = i;
          const parts = [
            c.candleAroma,
            c.candleColor,
            c.customLabelRequested && c.customLabelText ? `Etiqueta: "${c.customLabelText}"` : null,
            i.empanadaFilling
          ].filter(Boolean);
          return `${i.quantity}x ${i.productName}${parts.length ? ` (${parts.join(" \xB7 ")})` : ""}`;
        }).join(", ")
      });
    }
    res.json({ order: updated });
  } catch (err) {
    console.error("Admin update status error:", err);
    res.status(500).json({ error: "No se pudo actualizar el estado operativo." });
  }
});
adminRoutes.post(
  "/payments/:paymentId/reconcile-transfer",
  requireAdmin,
  async (req, res) => {
    try {
      const paymentId = Number(req.params.paymentId);
      const bankStatementRef = String(req.body?.bankStatementReference ?? "").trim();
      if (!Number.isInteger(paymentId)) {
        res.status(400).json({ error: "ID de pago inv\xE1lido." });
        return;
      }
      const [payment] = await db.select().from(payments).where(eq7(payments.id, paymentId)).limit(1);
      if (!payment) {
        res.status(404).json({ error: "Pago no encontrado." });
        return;
      }
      if (payment.provider !== "direct_bank_transfer" && payment.provider !== "cash_on_delivery") {
        res.status(403).json({
          error: "No se puede aprobar manualmente un pago con tarjeta o pasarela (PayPhone). La confirmaci\xF3n debe llegar verificada desde la pasarela."
        });
        return;
      }
      if (bankStatementRef.length < 5) {
        res.status(400).json({
          error: "Ingresa el n\xFAmero de movimiento o comprobante verificado en el estado de cuenta bancario (m\xEDnimo 5 caracteres)."
        });
        return;
      }
      if (payment.status === "APPROVED") {
        res.status(409).json({ error: "Esta transferencia ya fue conciliada." });
        return;
      }
      const result = await db.transaction(async (tx) => {
        const [updatedPayment] = await tx.update(payments).set({
          status: "APPROVED",
          transferReference: bankStatementRef,
          paidAt: /* @__PURE__ */ new Date(),
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq7(payments.id, payment.id)).returning();
        const [order] = await tx.select().from(orders).where(eq7(orders.id, payment.orderId)).limit(1);
        const [updatedOrder] = await tx.update(orders).set({
          paymentStatus: "APPROVED",
          operationalStatus: "PAGADO",
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq7(orders.id, payment.orderId)).returning();
        await tx.insert(transactionReferences).values({
          paymentId: payment.id,
          orderId: payment.orderId,
          referenceCode: bankStatementRef,
          webhookEventId: `bank_recon_${payment.id}_${bankStatementRef}`,
          providerStatus: "RECONCILED_BANK_STATEMENT",
          verifiedSignature: true,
          rawPayload: JSON.stringify({
            reconciledBy: req.admin?.email,
            bankStatementReference: bankStatementRef
          })
        });
        await tx.insert(orderStatusHistory).values({
          orderId: payment.orderId,
          previousOperationalStatus: order.operationalStatus,
          newOperationalStatus: "PAGADO",
          previousPaymentStatus: order.paymentStatus,
          newPaymentStatus: "APPROVED",
          changedBy: `admin_bank_reconciliation:${req.admin?.email ?? "staff"}`,
          reason: `Conciliaci\xF3n bancaria verificada (${payment.bankName}) Ref: ${bankStatementRef}`
        });
        return { updatedPayment, updatedOrder };
      });
      res.json(result);
    } catch (err) {
      console.error("Bank reconciliation error:", err);
      res.status(500).json({ error: "Error al conciliar transferencia." });
    }
  }
);
adminRoutes.get("/products", requireAdmin, async (_req, res) => {
  try {
    await ensureSeeded().catch((err) => {
      console.error("Non-fatal ensureSeeded error in /admin/products:", err);
    });
    const candleCats = await db.select({ id: categories.id }).from(categories).where(inArray2(categories.slug, ["ositos-recuerdos", "postres-esculturas"]));
    const catIds = candleCats.map((c) => c.id);
    const productColumns = {
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      priceCents: products.priceCents,
      isAvailable: products.isAvailable
    };
    const list = catIds.length > 0 ? await db.select(productColumns).from(products).where(inArray2(products.categoryId, catIds)).orderBy(asc2(products.id)) : await db.select(productColumns).from(products).orderBy(asc2(products.id));
    res.json({ products: list });
  } catch (err) {
    console.error("Admin products error:", err);
    res.status(500).json({ error: "Error al cargar productos." });
  }
});
adminRoutes.patch("/products/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "ID de producto inv\xE1lido." });
      return;
    }
    const updates = {
      updatedAt: /* @__PURE__ */ new Date()
    };
    if (req.body?.priceCents !== void 0) {
      const priceCents = Number(req.body.priceCents);
      if (!Number.isInteger(priceCents) || priceCents <= 0) {
        res.status(400).json({ error: "Precio inv\xE1lido." });
        return;
      }
      updates.priceCents = priceCents;
    }
    if (typeof req.body?.isAvailable === "boolean") {
      updates.isAvailable = req.body.isAvailable;
    }
    if (typeof req.body?.name === "string" && req.body.name.trim().length >= 2) {
      updates.name = req.body.name.trim();
    }
    if (typeof req.body?.description === "string" && req.body.description.trim().length >= 5) {
      updates.description = req.body.description.trim();
    }
    const [updated] = await db.update(products).set(updates).where(eq7(products.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: "Producto no encontrado." });
      return;
    }
    res.json({ product: updated });
  } catch (err) {
    console.error("Admin update product error:", err);
    res.status(500).json({ error: "No se pudo actualizar el producto." });
  }
});
adminRoutes.get("/settings", requireAdmin, async (_req, res) => {
  try {
    await ensureCommercialSettingsRow();
    await ensureSeeded().catch((err) => {
      console.error("Non-fatal ensureSeeded error in /admin/settings:", err);
    });
    const [store] = await db.select({
      id: commercialSettings.id,
      storeName: commercialSettings.storeName,
      storeAddress: commercialSettings.storeAddress,
      pickupInstructions: commercialSettings.pickupInstructions,
      whatsappBusinessPhone: commercialSettings.whatsappBusinessPhone,
      taxRatePercent: commercialSettings.taxRatePercent
    }).from(commercialSettings).limit(1);
    const sectors = await db.select().from(deliverySettings).orderBy(asc2(deliverySettings.id));
    const banks = await db.select().from(bankAccounts).orderBy(asc2(bankAccounts.id));
    res.json({ store, sectors, bankAccounts: banks });
  } catch (err) {
    console.error("Admin settings error:", err);
    res.status(500).json({ error: "Error al consultar configuraci\xF3n." });
  }
});
adminRoutes.put("/bank-accounts/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "ID de cuenta bancaria inv\xE1lido." });
      return;
    }
    const updates = {
      updatedAt: /* @__PURE__ */ new Date()
    };
    if (typeof req.body?.accountNumber === "string" && req.body.accountNumber.trim()) {
      updates.accountNumber = req.body.accountNumber.trim();
    }
    if (typeof req.body?.accountType === "string" && req.body.accountType.trim()) {
      updates.accountType = req.body.accountType.trim();
    }
    if (typeof req.body?.holderName === "string" && req.body.holderName.trim()) {
      updates.holderName = req.body.holderName.trim();
    }
    if (typeof req.body?.holderId === "string" && req.body.holderId.trim()) {
      updates.holderId = req.body.holderId.trim();
    }
    if (typeof req.body?.channelLabel === "string" && req.body.channelLabel.trim()) {
      updates.channelLabel = req.body.channelLabel.trim();
    }
    if (typeof req.body?.instructions === "string" && req.body.instructions.trim()) {
      updates.instructions = req.body.instructions.trim();
    }
    if (typeof req.body?.isActive === "boolean") {
      updates.isActive = req.body.isActive;
    }
    const [updated] = await db.update(bankAccounts).set(updates).where(eq7(bankAccounts.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: "Cuenta bancaria no encontrada." });
      return;
    }
    res.json({ bankAccount: updated });
  } catch (err) {
    console.error("Admin update bank account error:", err);
    res.status(500).json({ error: "No se pudo actualizar la cuenta bancaria." });
  }
});
adminRoutes.put("/settings", requireAdmin, async (req, res) => {
  try {
    const [current] = await db.select().from(commercialSettings).limit(1);
    if (!current) {
      res.status(500).json({ error: "Configuraci\xF3n comercial no encontrada." });
      return;
    }
    const [updated] = await db.update(commercialSettings).set({
      storeName: typeof req.body?.storeName === "string" && req.body.storeName.trim() ? req.body.storeName.trim() : current.storeName,
      storeAddress: typeof req.body?.storeAddress === "string" && req.body.storeAddress.trim() ? req.body.storeAddress.trim() : current.storeAddress,
      pickupInstructions: typeof req.body?.pickupInstructions === "string" && req.body.pickupInstructions.trim() ? req.body.pickupInstructions.trim() : current.pickupInstructions,
      whatsappBusinessPhone: typeof req.body?.whatsappBusinessPhone === "string" && req.body.whatsappBusinessPhone.trim() ? req.body.whatsappBusinessPhone.trim() : current.whatsappBusinessPhone,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq7(commercialSettings.id, current.id)).returning({
      id: commercialSettings.id,
      storeName: commercialSettings.storeName,
      storeAddress: commercialSettings.storeAddress,
      pickupInstructions: commercialSettings.pickupInstructions,
      whatsappBusinessPhone: commercialSettings.whatsappBusinessPhone,
      taxRatePercent: commercialSettings.taxRatePercent
    });
    res.json({ store: updated });
  } catch (err) {
    console.error("Admin save settings error:", err);
    res.status(500).json({ error: "No se pudo guardar la configuraci\xF3n." });
  }
});
adminRoutes.put("/delivery/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "ID de sector inv\xE1lido." });
      return;
    }
    const updates = {};
    if (req.body?.feeCents !== void 0) {
      const fee = Number(req.body.feeCents);
      if (!Number.isInteger(fee) || fee < 0) {
        res.status(400).json({ error: "Costo de env\xEDo inv\xE1lido." });
        return;
      }
      updates.feeCents = fee;
    }
    if (req.body?.freeThresholdCents !== void 0) {
      const t = req.body.freeThresholdCents === null ? null : Number(req.body.freeThresholdCents);
      if (t !== null && (!Number.isInteger(t) || t < 0)) {
        res.status(400).json({ error: "Umbral de env\xEDo gratis inv\xE1lido." });
        return;
      }
      updates.freeThresholdCents = t;
    }
    if (typeof req.body?.isActive === "boolean") {
      updates.isActive = req.body.isActive;
    }
    const [updated] = await db.update(deliverySettings).set(updates).where(eq7(deliverySettings.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: "Sector no encontrado." });
      return;
    }
    res.json({ sector: updated });
  } catch (err) {
    console.error("Admin update delivery error:", err);
    res.status(500).json({ error: "No se pudo actualizar la tarifa de entrega." });
  }
});

// src/app.ts
function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString("utf8");
      }
    })
  );
  app.get("/api/health", async (_req, res) => {
    const connInfo = getConnectionUrlInfo();
    const hasSqlHost = Boolean(process.env["SQL_HOST"]?.trim());
    let dbConnected = false;
    let dbErrorCode = null;
    try {
      await db.execute(sql3`SELECT 1 AS ok`);
      dbConnected = true;
    } catch (err) {
      const e = err;
      dbErrorCode = e?.code || e?.name || (!connInfo.source && !hasSqlHost ? "MISSING_DB_CONFIG" : "DB_ERROR");
    }
    const paymentConfig = getPublicPaymentConfig();
    res.json({
      ok: dbConnected,
      service: "lumina-velas-ecommerce",
      dbConnected,
      dbErrorCode,
      dbSource: connInfo.source ?? (hasSqlHost ? "SQL_HOST" : null),
      payphoneConfigured: paymentConfig.payphoneConfigured,
      payphoneBoxConfigured: paymentConfig.payphoneBoxConfigured
    });
  });
  app.use("/api", publicRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Ruta de API no encontrada." });
  });
  return app;
}

// vercel-handler.ts
var cachedApp = null;
function handler(req, res) {
  try {
    if (!cachedApp) {
      cachedApp = createApp();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error("Vercel handler fatal error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        error: "Error interno al inicializar el servidor API."
      });
    }
  }
}
export {
  handler as default
};
