CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"caption" text,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "photos_size" CHECK ("photos"."width" > 0 AND "photos"."height" > 0 AND "photos"."bytes" > 0),
	CONSTRAINT "photos_caption_has_text" CHECK ("photos"."caption" IS NULL OR char_length(btrim("photos"."caption")) > 0),
	CONSTRAINT "photos_removed_by_whom" CHECK (("photos"."removed_at" IS NULL) = ("photos"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_batch_id_index" ON "photos" USING btree ("batch_id");--> statement-breakpoint
-- A saved photo only changes once: when it's removed, which hides it.
CREATE FUNCTION "photos_only_removed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND OLD."removed_at" IS NULL AND NEW."removed_at" IS NOT NULL
		AND to_jsonb(NEW) - 'removed_at' - 'removed_by' = to_jsonb(OLD) - 'removed_at' - 'removed_by' THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'a photo is never changed or deleted, only removed once';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "photos_only_removed"
BEFORE UPDATE OR DELETE ON "photos"
FOR EACH ROW EXECUTE FUNCTION "photos_only_removed"();