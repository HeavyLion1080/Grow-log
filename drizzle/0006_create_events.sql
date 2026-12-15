CREATE TYPE "public"."event_type" AS ENUM('cloned', 'rooted', 'moved', 'to_veg', 'flipped', 'harvested', 'dry_done', 'archived', 'loss', 'note');--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "event_type" NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"batch_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"zone_id" uuid,
	"loss_count" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_moved_has_zone" CHECK ("events"."type" <> 'moved' OR "events"."zone_id" IS NOT NULL),
	CONSTRAINT "events_loss_count_only_on_loss" CHECK (("events"."type" = 'loss') = ("events"."loss_count" IS NOT NULL)),
	CONSTRAINT "events_loss_count_positive" CHECK ("events"."loss_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_batch_id_occurred_at_index" ON "events" USING btree ("batch_id","occurred_at");