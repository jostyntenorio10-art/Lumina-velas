-- Lumina Velas — Script único e idempotente para crear el esquema en Supabase (PostgreSQL)
-- Copia y pega todo este archivo en: Supabase -> SQL Editor -> New Query -> Run

CREATE TABLE IF NOT EXISTS "users" (
  "id" serial PRIMARY KEY NOT NULL,
  "uid" text NOT NULL,
  "email" text NOT NULL,
  "full_name" text,
  "role" text DEFAULT 'customer' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "users_uid_unique" UNIQUE("uid")
);

CREATE TABLE IF NOT EXISTS "admins" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer REFERENCES "public"."users"("id"),
  "email" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "admins_email_unique" UNIQUE("email")
);

CREATE TABLE IF NOT EXISTS "categories" (
  "id" serial PRIMARY KEY NOT NULL,
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "description" text NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);

CREATE TABLE IF NOT EXISTS "products" (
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
);

CREATE TABLE IF NOT EXISTS "customers" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer REFERENCES "public"."users"("id"),
  "full_name" text NOT NULL,
  "email" text NOT NULL,
  "phone" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "addresses" (
  "id" serial PRIMARY KEY NOT NULL,
  "customer_id" integer NOT NULL REFERENCES "public"."customers"("id"),
  "street_address" text NOT NULL,
  "sector" text NOT NULL,
  "reference_note" text,
  "city" text DEFAULT 'Quito' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "commercial_settings" (
  "id" serial PRIMARY KEY NOT NULL,
  "store_name" text DEFAULT 'Lumina Velas' NOT NULL,
  "store_address" text DEFAULT 'Av. Pedro Vicente Maldonado y puente de Guajalo' NOT NULL,
  "pickup_instructions" text DEFAULT 'Presenta tu número de pedido al retirar en taller. Para pedidos con etiqueta personalizada coordinamos confirmación por WhatsApp.' NOT NULL,
  "whatsapp_business_phone" text DEFAULT '593989953401' NOT NULL,
  "tax_rate_percent" integer DEFAULT 0 NOT NULL,
  "admin_password_hash" text,
  "admin_claimed" boolean DEFAULT false NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "delivery_settings" (
  "id" serial PRIMARY KEY NOT NULL,
  "sector_name" text NOT NULL,
  "fee_cents" integer NOT NULL,
  "free_threshold_cents" integer,
  "estimated_minutes" integer DEFAULT 35 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  CONSTRAINT "delivery_settings_sector_name_unique" UNIQUE("sector_name"),
  CONSTRAINT "delivery_fee_non_negative" CHECK ("delivery_settings"."fee_cents" >= 0)
);

CREATE TABLE IF NOT EXISTS "bank_accounts" (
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
);

CREATE TABLE IF NOT EXISTS "orders" (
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
);

CREATE TABLE IF NOT EXISTS "order_items" (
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
);

CREATE TABLE IF NOT EXISTS "payments" (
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
);

CREATE TABLE IF NOT EXISTS "transaction_references" (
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
);

CREATE TABLE IF NOT EXISTS "order_status_history" (
  "id" serial PRIMARY KEY NOT NULL,
  "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
  "previous_operational_status" text,
  "new_operational_status" text NOT NULL,
  "previous_payment_status" text,
  "new_payment_status" text NOT NULL,
  "changed_by" text NOT NULL,
  "reason" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "notification_logs" (
  "id" serial PRIMARY KEY NOT NULL,
  "order_id" integer NOT NULL REFERENCES "public"."orders"("id") ON DELETE cascade,
  "channel" text NOT NULL,
  "event_type" text NOT NULL,
  "recipient" text NOT NULL,
  "delivery_status" text NOT NULL,
  "message_body" text NOT NULL,
  "provider_response" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
