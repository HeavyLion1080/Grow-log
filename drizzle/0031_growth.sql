ALTER TYPE "public"."event_type" ADD VALUE 'height';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'first_pistils';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'sprouted';--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "height_cm" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_height_only_on_height" CHECK (("events"."type"::text = 'height') = ("events"."height_cm" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_height_in_range" CHECK ("events"."height_cm" > 0 AND "events"."height_cm" <= 600);