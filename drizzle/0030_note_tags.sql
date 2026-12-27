CREATE TABLE "event_tags" (
	"event_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "event_tags_event_id_tag_id_pk" PRIMARY KEY("event_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "note_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "note_tags_name_length" CHECK (char_length(btrim("note_tags"."name")) BETWEEN 1 AND 30)
);
--> statement-breakpoint
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_tag_id_note_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."note_tags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "note_tags_name_unique" ON "note_tags" USING btree (lower("name"));--> statement-breakpoint
-- The ready-made tags, the same as READY_TAGS in db/note-tags.ts.
INSERT INTO "note_tags" ("id", "name") VALUES
	('7a600000-0000-4000-8000-000000000001', 'Pest'),
	('7a600000-0000-4000-8000-000000000002', 'Disease'),
	('7a600000-0000-4000-8000-000000000003', 'Deficiency'),
	('7a600000-0000-4000-8000-000000000004', 'IPM / spray'),
	('7a600000-0000-4000-8000-000000000005', 'Feeding'),
	('7a600000-0000-4000-8000-000000000006', 'Training'),
	('7a600000-0000-4000-8000-000000000007', 'Environment'),
	('7a600000-0000-4000-8000-000000000008', 'Equipment');
--> statement-breakpoint
-- A note's tags are part of the event, so they're append-only like it.
CREATE FUNCTION "event_tags_reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'event_tags is append-only: % is not allowed', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "event_tags_append_only"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "event_tags"
FOR EACH STATEMENT EXECUTE FUNCTION "event_tags_reject_change"();
--> statement-breakpoint
CREATE FUNCTION "event_tags_only_on_notes"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF (SELECT "type"::text FROM "events" WHERE "id" = NEW."event_id") IS DISTINCT FROM 'note' THEN
		RAISE EXCEPTION 'only a note can have tags';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "event_tags_only_on_notes"
BEFORE INSERT ON "event_tags"
FOR EACH ROW EXECUTE FUNCTION "event_tags_only_on_notes"();
