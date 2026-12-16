ALTER TABLE "events" ADD COLUMN "replaces_event_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_batch_id_voids_event_id_unique" UNIQUE("batch_id","voids_event_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_replaces_voided_event_fk" FOREIGN KEY ("batch_id","replaces_event_id") REFERENCES "public"."events"("batch_id","voids_event_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_replaces_event_id_unique" UNIQUE("replaces_event_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_not_replacing_itself" CHECK ("events"."replaces_event_id" <> "events"."id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_void_replaces_nothing" CHECK ("events"."type"::text <> 'voided' OR "events"."replaces_event_id" IS NULL);