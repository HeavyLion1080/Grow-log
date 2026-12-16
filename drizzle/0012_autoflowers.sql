ALTER TYPE "public"."event_type" ADD VALUE 'flowering' BEFORE 'harvested';--> statement-breakpoint
ALTER TABLE "strains" ADD COLUMN "is_autoflower" boolean DEFAULT false NOT NULL;