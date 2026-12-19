CREATE TABLE "bank_accounts" (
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
