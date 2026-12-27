ALTER TYPE "public"."event_type" ADD VALUE 'rating';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'problem';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'training';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'follow_up';--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "aspect" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "detail" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "score" smallint;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "follows_event_id" uuid;--> statement-breakpoint
ALTER TABLE "schedule_task_versions" ADD COLUMN "training" text;--> statement-breakpoint
ALTER TABLE "schedule_tasks" ADD COLUMN "training" text;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_follows_event_id_events_id_fk" FOREIGN KEY ("follows_event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_follows_event_id_index" ON "events" USING btree ("follows_event_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_aspect_fits_type" CHECK (CASE "events"."type"::text WHEN 'rating' THEN "events"."aspect" IS NOT NULL AND "events"."aspect" IN ('vigor', 'leafiness', 'frost', 'terps', 'amber') WHEN 'problem' THEN "events"."aspect" IS NOT NULL AND "events"."aspect" IN ('pest', 'disease', 'deficiency', 'toxicity') ELSE "events"."aspect" IS NULL END);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_detail_fits_type" CHECK (CASE WHEN "events"."type"::text IN ('problem', 'training') THEN "events"."detail" IS NOT NULL WHEN "events"."type"::text = 'rating' THEN "events"."detail" IS NULL OR "events"."aspect" IS NOT DISTINCT FROM 'terps' WHEN "events"."type"::text = 'task' THEN "events"."detail" IS NULL OR "events"."task_skipped" IS FALSE ELSE "events"."detail" IS NULL END);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_detail_length" CHECK (char_length(btrim("events"."detail")) BETWEEN 1 AND 60);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_score_fits_type" CHECK (CASE WHEN "events"."type"::text = 'rating' AND "events"."aspect" IS NOT DISTINCT FROM 'amber' THEN "events"."score" IS NOT NULL AND "events"."score" BETWEEN 0 AND 100 WHEN "events"."type"::text = 'rating' THEN "events"."score" IS NOT NULL AND "events"."score" BETWEEN 1 AND 10 WHEN "events"."type"::text = 'follow_up' THEN "events"."score" IS NULL OR "events"."score" BETWEEN 1 AND 10 ELSE "events"."score" IS NULL END);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_follows_only_on_follow_up" CHECK (("events"."type"::text = 'follow_up') = ("events"."follows_event_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "schedule_tasks" ADD CONSTRAINT "schedule_tasks_training_only_once" CHECK ("schedule_tasks"."training" IS NULL OR "schedule_tasks"."every_days" IS NULL);--> statement-breakpoint
ALTER TABLE "schedule_tasks" ADD CONSTRAINT "schedule_tasks_training_length" CHECK (char_length(btrim("schedule_tasks"."training")) BETWEEN 1 AND 60);--> statement-breakpoint
-- A follow-up answers a training (also a ticked task that's one) or a problem. Only a training's has a score.
CREATE FUNCTION "events_follow_up_target"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	target_type text;
	target_detail text;
BEGIN
	IF NEW."type"::text <> 'follow_up' THEN
		RETURN NEW;
	END IF;
	SELECT "type"::text, "detail" INTO target_type, target_detail FROM "events" WHERE "id" = NEW."follows_event_id";
	IF target_type = 'problem' AND NEW."score" IS NULL THEN
		RETURN NEW;
	END IF;
	IF target_type = 'training' OR (target_type = 'task' AND target_detail IS NOT NULL) THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'a follow-up only goes on a training, or without a score on a problem';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "events_follow_up_target"
BEFORE INSERT ON "events"
FOR EACH ROW EXECUTE FUNCTION "events_follow_up_target"();
