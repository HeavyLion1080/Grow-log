ALTER TABLE "room_lights" ADD COLUMN "on_at" time;--> statement-breakpoint
ALTER TABLE "room_targets" ADD COLUMN "night_temp_low_c" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "room_targets" ADD COLUMN "night_temp_high_c" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "room_targets" ADD COLUMN "night_humidity_low" numeric(4, 1);--> statement-breakpoint
ALTER TABLE "room_targets" ADD COLUMN "night_humidity_high" numeric(4, 1);--> statement-breakpoint
ALTER TABLE "room_lights" ADD CONSTRAINT "room_lights_on_at" CHECK ("room_lights"."on_at" IS NULL OR ("room_lights"."hours_on" > 0 AND "room_lights"."hours_on" < 24));--> statement-breakpoint
ALTER TABLE "room_targets" ADD CONSTRAINT "room_targets_night" CHECK ("room_targets"."night_temp_low_c" <= "room_targets"."night_temp_high_c" AND "room_targets"."night_humidity_low" <= "room_targets"."night_humidity_high" AND "room_targets"."night_temp_low_c" BETWEEN -20 AND 60 AND "room_targets"."night_temp_high_c" BETWEEN -20 AND 60 AND "room_targets"."night_humidity_low" BETWEEN 0 AND 100 AND "room_targets"."night_humidity_high" BETWEEN 0 AND 100);