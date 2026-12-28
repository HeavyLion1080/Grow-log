CREATE TABLE "photo_uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "event_id" uuid;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "plant_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "asks_for_photos" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_plant_id_index" ON "photos" USING btree ("plant_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "photos_only_removed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND OLD."removed_at" IS NULL AND (
		(NEW."removed_at" IS NOT NULL AND to_jsonb(NEW) - 'removed_at' - 'removed_by' = to_jsonb(OLD) - 'removed_at' - 'removed_by')
		OR to_jsonb(NEW) - 'taken_at' - 'caption' - 'event_id' = to_jsonb(OLD) - 'taken_at' - 'caption' - 'event_id'
	) THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'only a photo''s day, text and event can change, and it is removed once, never deleted';
END;
$$;
