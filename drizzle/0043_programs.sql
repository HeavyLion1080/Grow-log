CREATE TABLE "program_checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"table_program_id" uuid NOT NULL,
	"turn" integer NOT NULL,
	"program_step_id" uuid NOT NULL,
	"step_name" text NOT NULL,
	"day" date NOT NULL,
	"is_skipped" boolean DEFAULT false NOT NULL,
	"event_ids" uuid[] NOT NULL,
	"user_id" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "program_checks_turn_from_1" CHECK ("program_checks"."turn" >= 1),
	CONSTRAINT "program_checks_skipped_logs_nothing" CHECK ((cardinality("program_checks"."event_ids") = 0) = "program_checks"."is_skipped"),
	CONSTRAINT "program_checks_removed_by_whom" CHECK (("program_checks"."removed_at" IS NULL) = ("program_checks"."removed_by" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "program_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"recipe_id" uuid,
	"name" text,
	"days" integer NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "program_steps_recipe_or_name" CHECK (num_nonnulls("program_steps"."recipe_id", "program_steps"."name") = 1),
	CONSTRAINT "program_steps_name_length" CHECK (char_length(btrim("program_steps"."name")) BETWEEN 1 AND 100),
	CONSTRAINT "program_steps_days_in_range" CHECK ("program_steps"."days" BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "programs_kind" CHECK ("programs"."kind" IN ('feeding', 'pest')),
	CONSTRAINT "programs_name_length" CHECK (char_length(btrim("programs"."name")) BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "table_programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"table_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"amount" numeric(8, 2),
	"unit" text,
	"measured_as" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "table_programs_amount_with_unit" CHECK (num_nonnulls("table_programs"."amount", "table_programs"."unit", "table_programs"."measured_as") IN (0, 3)),
	CONSTRAINT "table_programs_amount_in_range" CHECK ("table_programs"."amount" > 0 AND "table_programs"."amount" <= 100000),
	CONSTRAINT "table_programs_unit" CHECK ("table_programs"."unit" IN ('gal', 'L', 'ml')),
	CONSTRAINT "table_programs_measured_as" CHECK ("table_programs"."measured_as" IN ('per_plant', 'total')),
	CONSTRAINT "table_programs_removed_by_whom" CHECK (("table_programs"."removed_at" IS NULL) = ("table_programs"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_table_program_id_table_programs_id_fk" FOREIGN KEY ("table_program_id") REFERENCES "public"."table_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_program_step_id_program_steps_id_fk" FOREIGN KEY ("program_step_id") REFERENCES "public"."program_steps"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_checks" ADD CONSTRAINT "program_checks_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_steps" ADD CONSTRAINT "program_steps_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_programs" ADD CONSTRAINT "table_programs_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_programs" ADD CONSTRAINT "table_programs_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_programs" ADD CONSTRAINT "table_programs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_programs" ADD CONSTRAINT "table_programs_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "program_checks_one_per_turn" ON "program_checks" USING btree ("table_program_id","turn") WHERE "program_checks"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "program_steps_program_id_index" ON "program_steps" USING btree ("program_id");--> statement-breakpoint
CREATE UNIQUE INDEX "programs_name_unique" ON "programs" USING btree (lower("name")) WHERE "programs"."hidden_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "table_programs_once_per_table" ON "table_programs" USING btree ("table_id","program_id") WHERE "table_programs"."removed_at" IS NULL;