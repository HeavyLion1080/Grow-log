CREATE TABLE "reservoirs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"capacity_gallons" numeric(5, 1),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "reservoirs_capacity_in_range" CHECK ("reservoirs"."capacity_gallons" > 0 AND "reservoirs"."capacity_gallons" <= 5000)
);
--> statement-breakpoint
CREATE TABLE "table_reservoirs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" uuid NOT NULL,
	"reservoir_id" uuid,
	"from_day" date NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "table_reservoirs_removed_by_whom" CHECK (("table_reservoirs"."removed_at" IS NULL) = ("table_reservoirs"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "readings" DROP CONSTRAINT "readings_has_a_value";--> statement-breakpoint
ALTER TABLE "readings" ALTER COLUMN "room_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "readings" ADD COLUMN "reservoir_id" uuid;--> statement-breakpoint
ALTER TABLE "readings" ADD COLUMN "ec" numeric(4, 2);--> statement-breakpoint
ALTER TABLE "readings" ADD COLUMN "ph" numeric(4, 2);--> statement-breakpoint
ALTER TABLE "readings" ADD COLUMN "water_temp_c" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "table_reservoirs" ADD CONSTRAINT "table_reservoirs_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_reservoirs" ADD CONSTRAINT "table_reservoirs_reservoir_id_reservoirs_id_fk" FOREIGN KEY ("reservoir_id") REFERENCES "public"."reservoirs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_reservoirs" ADD CONSTRAINT "table_reservoirs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_reservoirs" ADD CONSTRAINT "table_reservoirs_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reservoirs_name_unique" ON "reservoirs" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "table_reservoirs_one_per_day" ON "table_reservoirs" USING btree ("table_id","from_day") WHERE "table_reservoirs"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "table_reservoirs_reservoir_id_index" ON "table_reservoirs" USING btree ("reservoir_id");--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_reservoir_id_reservoirs_id_fk" FOREIGN KEY ("reservoir_id") REFERENCES "public"."reservoirs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "readings_reservoir_id_taken_at_index" ON "readings" USING btree ("reservoir_id","taken_at");--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_of_one_thing" CHECK (CASE WHEN "readings"."reservoir_id" IS NULL
        THEN "readings"."room_id" IS NOT NULL AND num_nonnulls("readings"."temp_c", "readings"."humidity") > 0 AND num_nonnulls("readings"."ec", "readings"."ph", "readings"."water_temp_c") = 0
        ELSE "readings"."room_id" IS NULL AND "readings"."kind" = 'spot' AND num_nonnulls("readings"."temp_c", "readings"."humidity") = 0 AND num_nonnulls("readings"."ec", "readings"."ph", "readings"."water_temp_c") > 0
      END);--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_ec_in_range" CHECK ("readings"."ec" >= 0 AND "readings"."ec" <= 20);--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_ph_in_range" CHECK ("readings"."ph" >= 0 AND "readings"."ph" <= 14);--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_water_temp_in_range" CHECK ("readings"."water_temp_c" >= -20 AND "readings"."water_temp_c" <= 60);