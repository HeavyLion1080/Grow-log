ALTER TABLE "rooms" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "own_label" text;--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_own_label_length" CHECK (char_length(btrim("zones"."own_label")) BETWEEN 1 AND 20);--> statement-breakpoint
-- Two zones on a table never show the same label (T64). Checked at the end of a save, so labels can be swapped.
ALTER TABLE "zones" ADD CONSTRAINT "zones_shown_label_unique" EXCLUDE USING btree ("table_id" WITH =, (coalesce("own_label", "label")) WITH =) DEFERRABLE INITIALLY DEFERRED;
