ALTER TYPE "public"."event_type" ADD VALUE 'split';--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "split_event_id" uuid;--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_split_event_id_events_id_fk" FOREIGN KEY ("split_event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batches_split_event_id_index" ON "batches" USING btree ("split_event_id");