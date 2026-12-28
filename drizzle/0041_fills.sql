CREATE TABLE "recipe_products" (
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"product" text NOT NULL,
	"per_gallon" numeric(6, 2) NOT NULL,
	"unit" text NOT NULL,
	CONSTRAINT "recipe_products_recipe_id_position_pk" PRIMARY KEY("recipe_id","position"),
	CONSTRAINT "recipe_products_per_gallon_in_range" CHECK ("recipe_products"."per_gallon" > 0 AND "recipe_products"."per_gallon" <= 1000),
	CONSTRAINT "recipe_products_unit" CHECK ("recipe_products"."unit" IN ('g', 'ml'))
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"replaces_recipe_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "recipes_replaces_recipe_id_unique" UNIQUE("replaces_recipe_id")
);
--> statement-breakpoint
CREATE TABLE "reservoir_fills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reservoir_id" uuid NOT NULL,
	"filled_at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"gallons" numeric(5, 1),
	"recipe_id" uuid,
	"reading_id" uuid,
	"notes" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "reservoir_fills_reading_id_unique" UNIQUE("reading_id"),
	CONSTRAINT "reservoir_fills_kind" CHECK ("reservoir_fills"."kind" IN ('fill', 'top_up')),
	CONSTRAINT "reservoir_fills_gallons_in_range" CHECK ("reservoir_fills"."gallons" > 0 AND "reservoir_fills"."gallons" <= 5000),
	CONSTRAINT "reservoir_fills_removed_by_whom" CHECK (("reservoir_fills"."removed_at" IS NULL) = ("reservoir_fills"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "recipe_products" ADD CONSTRAINT "recipe_products_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_replaces_recipe_id_recipes_id_fk" FOREIGN KEY ("replaces_recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_reservoir_id_reservoirs_id_fk" FOREIGN KEY ("reservoir_id") REFERENCES "public"."reservoirs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_reading_id_readings_id_fk" FOREIGN KEY ("reading_id") REFERENCES "public"."readings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservoir_fills" ADD CONSTRAINT "reservoir_fills_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "recipes_name_unique" ON "recipes" USING btree (lower("name")) WHERE "recipes"."hidden_at" IS NULL;--> statement-breakpoint
CREATE INDEX "reservoir_fills_reservoir_id_filled_at_index" ON "reservoir_fills" USING btree ("reservoir_id","filled_at");