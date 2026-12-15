ALTER TYPE "public"."event_type" ADD VALUE 'voided';--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "voids_event_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_batch_id_id_unique" UNIQUE("batch_id","id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_voids_event_same_batch_fk" FOREIGN KEY ("batch_id","voids_event_id") REFERENCES "public"."events"("batch_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_voids_event_id_unique" UNIQUE("voids_event_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_voids_event_only_on_voided" CHECK (("events"."type"::text = 'voided') = ("events"."voids_event_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_not_voiding_itself" CHECK ("events"."voids_event_id" <> "events"."id");