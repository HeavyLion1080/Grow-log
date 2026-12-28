-- A herm can be marked as dealt with, like a problem (T295): a follow-up without a score.
CREATE OR REPLACE FUNCTION "events_follow_up_target"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	target_type text;
	target_detail text;
BEGIN
	IF NEW."type"::text <> 'follow_up' THEN
		RETURN NEW;
	END IF;
	SELECT "type"::text, "detail" INTO target_type, target_detail FROM "events" WHERE "id" = NEW."follows_event_id";
	IF target_type IN ('problem', 'herm') AND NEW."score" IS NULL THEN
		RETURN NEW;
	END IF;
	IF target_type = 'training' OR (target_type = 'task' AND target_detail IS NOT NULL) THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'a follow-up only goes on a training, or without a score on a problem or herm';
END;
$$;
