CREATE TABLE "room_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"from_day" date NOT NULL,
	"temp_low_c" numeric(5, 2),
	"temp_high_c" numeric(5, 2),
	"humidity_low" numeric(4, 1),
	"humidity_high" numeric(4, 1),
	"vpd_low" numeric(4, 2),
	"vpd_high" numeric(4, 2),
	"dew_point_low_c" numeric(5, 2),
	"dew_point_high_c" numeric(5, 2),
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "room_targets_low_to_high" CHECK ("room_targets"."temp_low_c" <= "room_targets"."temp_high_c" AND "room_targets"."humidity_low" <= "room_targets"."humidity_high" AND "room_targets"."vpd_low" <= "room_targets"."vpd_high" AND "room_targets"."dew_point_low_c" <= "room_targets"."dew_point_high_c"),
	CONSTRAINT "room_targets_in_range" CHECK ("room_targets"."temp_low_c" >= -20 AND "room_targets"."temp_high_c" >= -20 AND "room_targets"."temp_low_c" <= 60 AND "room_targets"."temp_high_c" <= 60 AND "room_targets"."humidity_low" >= 0 AND "room_targets"."humidity_high" >= 0 AND "room_targets"."humidity_low" <= 100 AND "room_targets"."humidity_high" <= 100 AND "room_targets"."vpd_low" >= 0 AND "room_targets"."vpd_high" >= 0 AND "room_targets"."vpd_low" <= 10 AND "room_targets"."vpd_high" <= 10 AND "room_targets"."dew_point_low_c" >= -20 AND "room_targets"."dew_point_high_c" >= -20 AND "room_targets"."dew_point_low_c" <= 60 AND "room_targets"."dew_point_high_c" <= 60),
	CONSTRAINT "room_targets_removed_by_whom" CHECK (("room_targets"."removed_at" IS NULL) = ("room_targets"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "room_targets" ADD CONSTRAINT "room_targets_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_targets" ADD CONSTRAINT "room_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_targets" ADD CONSTRAINT "room_targets_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "room_targets_one_per_day" ON "room_targets" USING btree ("room_id","from_day") WHERE "room_targets"."removed_at" IS NULL;