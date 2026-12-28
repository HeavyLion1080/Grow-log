CREATE TABLE "plant_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"choice" text NOT NULL,
	"notes" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "plant_choices_choice" CHECK ("plant_choices"."choice" IN ('count', 'leave_out')),
	CONSTRAINT "plant_choices_notes_length" CHECK (char_length("plant_choices"."notes") BETWEEN 1 AND 500)
);
--> statement-breakpoint
ALTER TABLE "plant_choices" ADD CONSTRAINT "plant_choices_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_choices" ADD CONSTRAINT "plant_choices_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_choices" ADD CONSTRAINT "plant_choices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plant_choices_plant_id_index" ON "plant_choices" USING btree ("plant_id");