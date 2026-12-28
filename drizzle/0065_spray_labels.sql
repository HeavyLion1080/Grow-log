CREATE TABLE "spray_labels" (
	"name" text PRIMARY KEY NOT NULL,
	"reentry_hours" smallint,
	"harvest_days" smallint,
	CONSTRAINT "spray_labels_reentry_in_range" CHECK ("spray_labels"."reentry_hours" BETWEEN 0 AND 168),
	CONSTRAINT "spray_labels_harvest_in_range" CHECK ("spray_labels"."harvest_days" BETWEEN 0 AND 120)
);
--> statement-breakpoint
ALTER TABLE "program_checks" ADD COLUMN "recipe_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "spray_labels_name_unique" ON "spray_labels" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;