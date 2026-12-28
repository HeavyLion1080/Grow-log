ALTER TYPE "public"."event_type" ADD VALUE 'pollinated';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'reversed';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'pollen_collected';--> statement-breakpoint
CREATE TABLE "crosses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"father_kind" text NOT NULL,
	"father_pheno_id" uuid,
	"pollen_id" uuid,
	"pollen_used" numeric(8, 3),
	"father_name" text,
	"pollen_from" text,
	"is_whole" boolean DEFAULT true NOT NULL,
	"counts_in_averages" boolean DEFAULT false NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crosses_event_id_unique" UNIQUE("event_id"),
	CONSTRAINT "crosses_father_kind" CHECK ("crosses"."father_kind" IN ('pheno', 'pollen', 'several', 'typed', 'unknown')),
	CONSTRAINT "crosses_father_pheno_fits" CHECK (("crosses"."father_kind" = 'pheno') = ("crosses"."father_pheno_id" IS NOT NULL)),
	CONSTRAINT "crosses_pollen_fits" CHECK (("crosses"."father_kind" = 'pollen') = ("crosses"."pollen_id" IS NOT NULL)),
	CONSTRAINT "crosses_pollen_used_fits" CHECK ("crosses"."pollen_used" IS NULL OR ("crosses"."father_kind" = 'pollen' AND "crosses"."pollen_used" > 0 AND "crosses"."pollen_used" <= 10000)),
	CONSTRAINT "crosses_father_name_fits" CHECK (CASE WHEN "crosses"."father_name" IS NULL THEN "crosses"."father_kind" <> 'typed' ELSE "crosses"."father_kind" IN ('typed', 'several') AND char_length(btrim("crosses"."father_name")) BETWEEN 1 AND 100 END),
	CONSTRAINT "crosses_pollen_from_fits" CHECK ("crosses"."pollen_from" IS NULL OR ("crosses"."father_kind" IN ('typed', 'unknown') AND "crosses"."pollen_from" IN ('male', 'female')))
);
--> statement-breakpoint
CREATE TABLE "pollen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"amount" numeric(8, 3) NOT NULL,
	"unit" text NOT NULL,
	"kept_where" text,
	"gone_on" date,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pollen_event_id_unique" UNIQUE("event_id"),
	CONSTRAINT "pollen_amount_fits" CHECK ("pollen"."amount" > 0 AND "pollen"."amount" <= 10000),
	CONSTRAINT "pollen_unit" CHECK ("pollen"."unit" IN ('vials', 'grams')),
	CONSTRAINT "pollen_kept_where_length" CHECK (char_length(btrim("pollen"."kept_where")) BETWEEN 1 AND 100)
);
--> statement-breakpoint
CREATE TABLE "seed_lots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"strain_id" uuid NOT NULL,
	"cross_id" uuid,
	"seed_count" integer NOT NULL,
	"got_on" date,
	"kept_where" text,
	"is_feminized" boolean,
	"notes" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seed_lots_count_fits" CHECK ("seed_lots"."seed_count" BETWEEN 1 AND 100000),
	CONSTRAINT "seed_lots_feminized_fits" CHECK ("seed_lots"."cross_id" IS NULL OR "seed_lots"."is_feminized" IS NULL),
	CONSTRAINT "seed_lots_kept_where_length" CHECK (char_length(btrim("seed_lots"."kept_where")) BETWEEN 1 AND 100),
	CONSTRAINT "seed_lots_notes_length" CHECK (char_length("seed_lots"."notes") BETWEEN 1 AND 2000)
);
--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "seed_lot_id" uuid;--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "traits" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "crosses" ADD CONSTRAINT "crosses_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crosses" ADD CONSTRAINT "crosses_father_pheno_id_phenos_id_fk" FOREIGN KEY ("father_pheno_id") REFERENCES "public"."phenos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crosses" ADD CONSTRAINT "crosses_pollen_id_pollen_id_fk" FOREIGN KEY ("pollen_id") REFERENCES "public"."pollen"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crosses" ADD CONSTRAINT "crosses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pollen" ADD CONSTRAINT "pollen_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pollen" ADD CONSTRAINT "pollen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seed_lots" ADD CONSTRAINT "seed_lots_strain_id_strains_id_fk" FOREIGN KEY ("strain_id") REFERENCES "public"."strains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seed_lots" ADD CONSTRAINT "seed_lots_cross_id_crosses_id_fk" FOREIGN KEY ("cross_id") REFERENCES "public"."crosses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seed_lots" ADD CONSTRAINT "seed_lots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crosses_father_pheno_id_index" ON "crosses" USING btree ("father_pheno_id");--> statement-breakpoint
CREATE INDEX "crosses_pollen_id_index" ON "crosses" USING btree ("pollen_id");--> statement-breakpoint
CREATE INDEX "seed_lots_strain_id_index" ON "seed_lots" USING btree ("strain_id");--> statement-breakpoint
CREATE INDEX "seed_lots_cross_id_index" ON "seed_lots" USING btree ("cross_id");--> statement-breakpoint
ALTER TABLE "phenos" ADD CONSTRAINT "phenos_seed_lot_id_seed_lots_id_fk" FOREIGN KEY ("seed_lot_id") REFERENCES "public"."seed_lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "phenos_seed_lot_id_index" ON "phenos" USING btree ("seed_lot_id");