-- Room temp and humidity (T28b). A new table only, so code from before it still works.
CREATE TYPE "public"."reading_kind" AS ENUM('spot', 'day_low', 'day_high');--> statement-breakpoint
CREATE TYPE "public"."reading_source" AS ENUM('manual');--> statement-breakpoint
CREATE TABLE "readings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"kind" "reading_kind" NOT NULL,
	"source" "reading_source" DEFAULT 'manual' NOT NULL,
	"temp_c" numeric(5, 2),
	"humidity" numeric(4, 1),
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "readings_has_a_value" CHECK ("readings"."temp_c" IS NOT NULL OR "readings"."humidity" IS NOT NULL),
	CONSTRAINT "readings_temp_in_range" CHECK ("readings"."temp_c" >= -20 AND "readings"."temp_c" <= 60),
	CONSTRAINT "readings_humidity_in_range" CHECK ("readings"."humidity" >= 0 AND "readings"."humidity" <= 100),
	CONSTRAINT "readings_removed_by_whom" CHECK (("readings"."removed_at" IS NULL) = ("readings"."removed_by" IS NULL)),
	CONSTRAINT "readings_day_range_at_noon" CHECK ("readings"."kind" = 'spot' OR ("readings"."taken_at" AT TIME ZONE 'UTC')::time = '12:00:00')
);
--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "readings_room_id_taken_at_index" ON "readings" USING btree ("room_id","taken_at");--> statement-breakpoint
CREATE UNIQUE INDEX "readings_one_day_range" ON "readings" USING btree ("room_id","kind","taken_at") WHERE "readings"."kind" <> 'spot' AND "readings"."removed_at" IS NULL;