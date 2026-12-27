ALTER TYPE "public"."event_type" ADD VALUE 'mother_start';--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "mother_batch_id" uuid;--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_mother_batch_id_batches_id_fk" FOREIGN KEY ("mother_batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batches_mother_batch_id_index" ON "batches" USING btree ("mother_batch_id");--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_not_own_mother" CHECK ("batches"."mother_batch_id" IS DISTINCT FROM "batches"."id");--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_mother_not_on_split" CHECK ("batches"."mother_batch_id" IS NULL OR "batches"."split_event_id" IS NULL);