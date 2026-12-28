ALTER TABLE "hunt_batches" ADD COLUMN "skipped" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "hunts" ADD COLUMN "skipped" text[] DEFAULT '{}'::text[] NOT NULL;