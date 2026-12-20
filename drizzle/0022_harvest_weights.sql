-- Harvest and dry weights (T28). Nullable, so code from before it still works.
CREATE TYPE "public"."weighed_as" AS ENUM('whole_plant', 'fan_leaves_off', 'trimmed_on_stems', 'buds_only');--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "weight_grams" numeric(8, 1);--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "weighed_as" "weighed_as";--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_weight_only_on_harvest_and_dry" CHECK ("events"."weight_grams" IS NULL OR "events"."type"::text IN ('harvested', 'dry_done'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_weighed_as_on_weighed_harvest" CHECK (("events"."weighed_as" IS NOT NULL) = ("events"."type"::text = 'harvested' AND "events"."weight_grams" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_weight_in_range" CHECK ("events"."weight_grams" > 0 AND "events"."weight_grams" <= 100000);