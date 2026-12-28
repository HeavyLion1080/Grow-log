CREATE TABLE "taps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"device_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"page" text NOT NULL,
	"kind" text NOT NULL,
	"label" text,
	CONSTRAINT "taps_kind" CHECK ("taps"."kind" IN ('open', 'tap', 'save')),
	CONSTRAINT "taps_length" CHECK (char_length("taps"."page") <= 100 AND char_length("taps"."label") <= 60)
);
--> statement-breakpoint
CREATE INDEX "taps_at_index" ON "taps" USING btree ("at");