CREATE TABLE "tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "zones" DROP CONSTRAINT "zones_room_id_label_unique";--> statement-breakpoint
ALTER TABLE "zones" ALTER COLUMN "room_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "table_id" uuid;--> statement-breakpoint
-- Every room gets a "Table 1" that takes over its zones. Zones keep their ids, so moves still point to them.
INSERT INTO "tables" ("room_id", "name") SELECT "id", 'Table 1' FROM "rooms";--> statement-breakpoint
UPDATE "zones" SET "table_id" = "tables"."id" FROM "tables" WHERE "tables"."room_id" = "zones"."room_id";--> statement-breakpoint
ALTER TABLE "zones" ALTER COLUMN "table_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tables" ADD CONSTRAINT "tables_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tables_room_id_name_unique" ON "tables" USING btree ("room_id",lower("name"));--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_table_id_label_unique" UNIQUE("table_id","label");