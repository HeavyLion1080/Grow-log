-- Only moves have a zone. Fails on a database with older events that have one: it goes on through npm run db:reset.
ALTER TABLE "events" DROP CONSTRAINT "events_moved_has_zone";--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_zone_only_on_moves" CHECK (("events"."type" = 'moved') = ("events"."zone_id" IS NOT NULL));
