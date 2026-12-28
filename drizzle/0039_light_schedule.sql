CREATE TABLE "room_lights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"from_day" date NOT NULL,
	"hours_on" numeric(3, 1) NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "room_lights_hours" CHECK ("room_lights"."hours_on" >= 0 AND "room_lights"."hours_on" <= 24 AND "room_lights"."hours_on" * 2 = trunc("room_lights"."hours_on" * 2)),
	CONSTRAINT "room_lights_removed_by_whom" CHECK (("room_lights"."removed_at" IS NULL) = ("room_lights"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "room_lights" ADD CONSTRAINT "room_lights_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_lights" ADD CONSTRAINT "room_lights_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_lights" ADD CONSTRAINT "room_lights_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "room_lights_one_per_day" ON "room_lights" USING btree ("room_id","from_day") WHERE "room_lights"."removed_at" IS NULL;