-- A photo's day and text can be fixed while it isn't removed (T331). The rest still never changes.
CREATE OR REPLACE FUNCTION "photos_only_removed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND OLD."removed_at" IS NULL AND (
		(NEW."removed_at" IS NOT NULL AND to_jsonb(NEW) - 'removed_at' - 'removed_by' = to_jsonb(OLD) - 'removed_at' - 'removed_by')
		OR to_jsonb(NEW) - 'taken_at' - 'caption' = to_jsonb(OLD) - 'taken_at' - 'caption'
	) THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'only a photo''s day and text can change, and it is removed once, never deleted';
END;
$$;
