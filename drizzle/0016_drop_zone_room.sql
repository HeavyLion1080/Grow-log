ALTER TABLE "zones" DROP CONSTRAINT "zones_room_id_rooms_id_fk";
--> statement-breakpoint
ALTER TABLE "zones" DROP COLUMN "room_id";