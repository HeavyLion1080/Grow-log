ALTER TYPE "public"."event_type" ADD VALUE 'watered';--> statement-breakpoint
CREATE TABLE "waterings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"amount" numeric(8, 2),
	"unit" text,
	"measured_as" text,
	"recipe_id" uuid,
	"ec" numeric(4, 2),
	"ph" numeric(4, 2),
	"runoff_ec" numeric(4, 2),
	"runoff_ph" numeric(4, 2),
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waterings_amount_with_unit" CHECK (num_nonnulls("waterings"."amount", "waterings"."unit", "waterings"."measured_as") IN (0, 3)),
	CONSTRAINT "waterings_amount_in_range" CHECK ("waterings"."amount" > 0 AND "waterings"."amount" <= 100000),
	CONSTRAINT "waterings_unit" CHECK ("waterings"."unit" IN ('gal', 'L', 'ml')),
	CONSTRAINT "waterings_measured_as" CHECK ("waterings"."measured_as" IN ('per_plant', 'total')),
	CONSTRAINT "waterings_ec_in_range" CHECK ("waterings"."ec" BETWEEN 0 AND 20),
	CONSTRAINT "waterings_ph_in_range" CHECK ("waterings"."ph" BETWEEN 0 AND 14),
	CONSTRAINT "waterings_runoff_ec_in_range" CHECK ("waterings"."runoff_ec" BETWEEN 0 AND 20),
	CONSTRAINT "waterings_runoff_ph_in_range" CHECK ("waterings"."runoff_ph" BETWEEN 0 AND 14)
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "watering_id" uuid;--> statement-breakpoint
ALTER TABLE "waterings" ADD CONSTRAINT "waterings_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waterings" ADD CONSTRAINT "waterings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_watering_id_waterings_id_fk" FOREIGN KEY ("watering_id") REFERENCES "public"."waterings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_watering_id_index" ON "events" USING btree ("watering_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_watering_only_on_watered" CHECK (("events"."type"::text = 'watered') = ("events"."watering_id" IS NOT NULL));--> statement-breakpoint
-- What a watering was is part of its events, so it's append-only like them.
CREATE FUNCTION "waterings_reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'waterings is append-only: % is not allowed', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "waterings_append_only"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "waterings"
FOR EACH STATEMENT EXECUTE FUNCTION "waterings_reject_change"();
