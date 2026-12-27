CREATE TYPE "public"."check_in" AS ENUM('start', 'garden', 'end');--> statement-breakpoint
CREATE TYPE "public"."counts_from" AS ENUM('veg', 'flower', 'sown');--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'task';--> statement-breakpoint
CREATE TABLE "schedule_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid NOT NULL,
	"name" text NOT NULL,
	"counts_from" "counts_from" NOT NULL,
	"day" integer NOT NULL,
	"until_day" integer,
	"every_days" integer,
	"check_in" "check_in" NOT NULL,
	"counts_since" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "schedule_tasks_name_length" CHECK (char_length(btrim("schedule_tasks"."name")) BETWEEN 1 AND 100),
	CONSTRAINT "schedule_tasks_day_in_range" CHECK ("schedule_tasks"."day" BETWEEN 1 AND 300),
	CONSTRAINT "schedule_tasks_until_after_day" CHECK ("schedule_tasks"."until_day" BETWEEN "schedule_tasks"."day" AND 300),
	CONSTRAINT "schedule_tasks_repeats_until" CHECK ("schedule_tasks"."every_days" IS NULL OR ("schedule_tasks"."every_days" BETWEEN 1 AND 60 AND "schedule_tasks"."until_day" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "schedules_name_length" CHECK (char_length(btrim("schedules"."name")) BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "task_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"schedule_task_id" uuid NOT NULL,
	"task_name" text NOT NULL,
	"day" date NOT NULL,
	"is_skipped" boolean DEFAULT false NOT NULL,
	"user_id" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "task_checks_removed_by_whom" CHECK (("task_checks"."removed_at" IS NULL) = ("task_checks"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "schedule_task_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "task_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "task_skipped" boolean;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "schedule_id" uuid;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "schedule_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "schedule_tasks" ADD CONSTRAINT "schedule_tasks_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_schedule_task_id_schedule_tasks_id_fk" FOREIGN KEY ("schedule_task_id") REFERENCES "public"."schedule_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_tasks_schedule_id_index" ON "schedule_tasks" USING btree ("schedule_id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedules_name_unique" ON "schedules" USING btree (lower("name")) WHERE "schedules"."removed_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "task_checks_one_per_turn" ON "task_checks" USING btree ("run_id","schedule_task_id","day") WHERE "task_checks"."removed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_schedule_task_id_schedule_tasks_id_fk" FOREIGN KEY ("schedule_task_id") REFERENCES "public"."schedule_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_task_fields_only_on_task" CHECK (("events"."type"::text = 'task') = ("events"."schedule_task_id" IS NOT NULL) AND ("events"."type"::text = 'task') = ("events"."task_name" IS NOT NULL) AND ("events"."type"::text = 'task') = ("events"."task_skipped" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_schedule_since" CHECK (("runs"."schedule_id" IS NULL) = ("runs"."schedule_since" IS NULL));