ALTER TYPE "public"."counts_from" ADD VALUE 'clone';--> statement-breakpoint
ALTER TYPE "public"."counts_from" ADD VALUE 'drying';--> statement-breakpoint
ALTER TYPE "public"."counts_from" ADD VALUE 'dried';--> statement-breakpoint
ALTER TYPE "public"."counts_from" ADD VALUE 'harvest';--> statement-breakpoint
CREATE TABLE "batch_past_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"left_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schedule_tasks" ADD COLUMN "on_batches" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "task_checks" ADD COLUMN "event_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "batch_past_runs" ADD CONSTRAINT "batch_past_runs_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_past_runs" ADD CONSTRAINT "batch_past_runs_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batch_past_runs_run_id_index" ON "batch_past_runs" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "batch_past_runs_batch_id_index" ON "batch_past_runs" USING btree ("batch_id");--> statement-breakpoint
ALTER TABLE "schedule_tasks" ADD CONSTRAINT "schedule_tasks_on_batches_not_daily" CHECK (NOT "schedule_tasks"."on_batches" OR ("schedule_tasks"."every_days" IS NOT NULL AND "schedule_tasks"."every_days" > 1));