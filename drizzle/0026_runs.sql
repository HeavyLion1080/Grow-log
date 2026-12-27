CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "runs_name_length" CHECK (char_length(btrim("runs"."name")) BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "joined_run_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "runs_name_unique" ON "runs" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batches_run_id_index" ON "batches" USING btree ("run_id");--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_joined_run_at" CHECK (("batches"."run_id" IS NULL) = ("batches"."joined_run_at" IS NULL));