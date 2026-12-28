CREATE TABLE "event_plants" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"plant_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plant_marks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"what" text NOT NULL,
	"is_more" boolean,
	"height_cm" numeric(5, 1),
	"notes" text,
	"seen_at" timestamp with time zone NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "plant_marks_what" CHECK ("plant_marks"."what" IN ('height', 'smell', 'frost', 'ripeness', 'vigor', 'other')),
	CONSTRAINT "plant_marks_says_something" CHECK (CASE WHEN "plant_marks"."what" = 'other' THEN "plant_marks"."is_more" IS NULL AND "plant_marks"."notes" IS NOT NULL ELSE "plant_marks"."is_more" IS NOT NULL END),
	CONSTRAINT "plant_marks_height" CHECK ("plant_marks"."height_cm" IS NULL OR ("plant_marks"."what" = 'height' AND "plant_marks"."height_cm" > 0 AND "plant_marks"."height_cm" <= 600)),
	CONSTRAINT "plant_marks_removed_by_whom" CHECK (("plant_marks"."removed_at" IS NULL) = ("plant_marks"."removed_by" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "plant_places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"spot" integer,
	"zone_id" uuid,
	"is_gone" boolean DEFAULT false NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "plant_places_spot" CHECK ("plant_places"."spot" BETWEEN 1 AND 9 AND ("plant_places"."spot" IS NULL) = ("plant_places"."zone_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "plants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer GENERATED ALWAYS AS IDENTITY (sequence name "plants_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"batch_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_plants" ADD CONSTRAINT "event_plants_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_plants" ADD CONSTRAINT "event_plants_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_marks" ADD CONSTRAINT "plant_marks_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_marks" ADD CONSTRAINT "plant_marks_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_marks" ADD CONSTRAINT "plant_marks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_marks" ADD CONSTRAINT "plant_marks_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_places" ADD CONSTRAINT "plant_places_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_places" ADD CONSTRAINT "plant_places_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_places" ADD CONSTRAINT "plant_places_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_places" ADD CONSTRAINT "plant_places_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plants" ADD CONSTRAINT "plants_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plant_marks_plant_id_index" ON "plant_marks" USING btree ("plant_id");--> statement-breakpoint
CREATE INDEX "plant_places_plant_id_created_at_index" ON "plant_places" USING btree ("plant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "plants_code_unique" ON "plants" USING btree ("code");--> statement-breakpoint
CREATE INDEX "plants_batch_id_index" ON "plants" USING btree ("batch_id");--> statement-breakpoint
-- Where a plant was, and which plant an event is about, stay as they were saved.
CREATE FUNCTION "plants_only_added"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION '% is only added to, never changed', TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "plants_only_added" BEFORE UPDATE OR DELETE ON "plants" FOR EACH ROW EXECUTE FUNCTION "plants_only_added"();--> statement-breakpoint
CREATE TRIGGER "plant_places_only_added" BEFORE UPDATE OR DELETE ON "plant_places" FOR EACH ROW EXECUTE FUNCTION "plants_only_added"();--> statement-breakpoint
CREATE TRIGGER "event_plants_only_added" BEFORE UPDATE OR DELETE ON "event_plants" FOR EACH ROW EXECUTE FUNCTION "plants_only_added"();
