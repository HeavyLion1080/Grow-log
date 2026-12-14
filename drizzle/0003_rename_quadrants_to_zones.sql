-- Rename quadrants to zones in place, keeping existing rows.
ALTER TABLE "quadrants" RENAME TO "zones";--> statement-breakpoint
ALTER INDEX "quadrants_pkey" RENAME TO "zones_pkey";--> statement-breakpoint
ALTER TABLE "zones" RENAME CONSTRAINT "quadrants_room_id_label_unique" TO "zones_room_id_label_unique";--> statement-breakpoint
ALTER TABLE "zones" RENAME CONSTRAINT "quadrants_room_id_rooms_id_fk" TO "zones_room_id_rooms_id_fk";
