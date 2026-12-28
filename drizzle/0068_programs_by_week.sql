ALTER TABLE "program_checks" DROP CONSTRAINT "program_checks_skipped_logs_nothing";--> statement-breakpoint
ALTER TABLE "table_programs" ALTER COLUMN "table_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "program_checks" ADD COLUMN "fill_id" uuid;--> statement-breakpoint
ALTER TABLE "program_steps" ADD COLUMN "from_day" integer;--> statement-breakpoint
ALTER TABLE "program_steps" ADD COLUMN "to_day" integer;--> statement-breakpoint
ALTER TABLE "program_steps" ADD COLUMN "amount" numeric(8, 2);--> statement-breakpoint
ALTER TABLE "program_steps" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "program_steps" ADD COLUMN "measured_as" text;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD COLUMN "ph_adjuster" text;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD COLUMN "ph_ml" numeric(6, 1);--> statement-breakpoint
ALTER TABLE "table_programs" ADD COLUMN "reservoir_id" uuid;--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_fill_id_reservoir_fills_id_fk" FOREIGN KEY ("fill_id") REFERENCES "public"."reservoir_fills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_programs" ADD CONSTRAINT "table_programs_reservoir_id_reservoirs_id_fk" FOREIGN KEY ("reservoir_id") REFERENCES "public"."reservoirs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "table_programs_once_per_reservoir" ON "table_programs" USING btree ("reservoir_id","program_id") WHERE "table_programs"."removed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_skipped_logs_nothing" CHECK ((cardinality("program_checks"."event_ids") = 0 AND "program_checks"."fill_id" IS NULL) = "program_checks"."is_skipped");--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_flower_days" CHECK (num_nonnulls("program_steps"."from_day", "program_steps"."to_day") = 0 OR (num_nonnulls("program_steps"."from_day", "program_steps"."to_day") = 2 AND (("program_steps"."from_day" = 0 AND "program_steps"."to_day" = 0) OR ("program_steps"."from_day" >= 1 AND "program_steps"."to_day" >= "program_steps"."from_day" AND "program_steps"."to_day" <= 200))));--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_amount_with_unit" CHECK (num_nonnulls("program_steps"."amount", "program_steps"."unit", "program_steps"."measured_as") IN (0, 3));--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_amount_in_range" CHECK ("program_steps"."amount" > 0 AND "program_steps"."amount" <= 100000);--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_unit" CHECK ("program_steps"."unit" IN ('gal', 'L', 'ml'));--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_measured_as" CHECK ("program_steps"."measured_as" IN ('per_plant', 'total'));--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_ph_adjuster" CHECK (num_nonnulls("reservoir_fills"."ph_adjuster", "reservoir_fills"."ph_ml") IN (0, 2) AND "reservoir_fills"."ph_adjuster" IN ('up', 'down'));--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_ph_ml" CHECK ("reservoir_fills"."ph_ml" > 0 AND "reservoir_fills"."ph_ml" <= 10000);--> statement-breakpoint
ALTER TABLE "table_programs" ADD CONSTRAINT "table_programs_on_one_thing" CHECK (num_nonnulls("table_programs"."table_id", "table_programs"."reservoir_id") = 1);--> statement-breakpoint
-- What was in a recipe is what a fill or a watering was mixed from, so an edit adds a new version (T282).
CREATE FUNCTION "recipe_products_reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'recipe_products is append-only: % is not allowed', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "recipe_products_append_only"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "recipe_products"
FOR EACH STATEMENT EXECUTE FUNCTION "recipe_products_reject_change"();
