ALTER TABLE "batches" ADD COLUMN "seed_pop_id" uuid;--> statement-breakpoint
CREATE INDEX "batches_seed_pop_id_index" ON "batches" USING btree ("seed_pop_id");--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_not_from_pop_and_split" CHECK ("batches"."seed_pop_id" IS NULL OR "batches"."split_event_id" IS NULL);