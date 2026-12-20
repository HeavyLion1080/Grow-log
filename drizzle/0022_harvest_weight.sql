CREATE TYPE "public"."weighed_as" AS ENUM('whole_plant', 'fan_leaves_off', 'trimmed_on_stems', 'buds_only');--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "weight_grams" numeric(8, 1);--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "weighed_as" "weighed_as";--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_weight_only_at_harvest_or_dry_done" CHECK ("events"."weight_grams" IS NULL OR "events"."type"::text IN ('harvested', 'dry_done'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_weight_in_range" CHECK ("events"."weight_grams" > 0 AND "events"."weight_grams" <= 1000000);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_weighed_as_needs_weight" CHECK ("events"."weighed_as" IS NULL OR "events"."weight_grams" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_harvest_weight_has_weighed_as" CHECK ("events"."type"::text <> 'harvested' OR "events"."weight_grams" IS NULL OR "events"."weighed_as" IS NOT NULL);