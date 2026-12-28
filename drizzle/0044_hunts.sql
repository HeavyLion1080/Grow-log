CREATE TABLE "hunt_batches" (
	"hunt_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"is_control" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hunt_batches_hunt_id_batch_id_pk" PRIMARY KEY("hunt_id","batch_id")
);
--> statement-breakpoint
CREATE TABLE "hunts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hunts_name_length" CHECK (char_length(btrim("hunts"."name")) BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "hunt_batches" ADD CONSTRAINT "hunt_batches_hunt_id_hunts_id_fk" FOREIGN KEY ("hunt_id") REFERENCES "public"."hunts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hunt_batches" ADD CONSTRAINT "hunt_batches_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hunt_batches_batch_id_index" ON "hunt_batches" USING btree ("batch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "hunts_name_unique" ON "hunts" USING btree (lower("name"));