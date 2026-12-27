CREATE TABLE "run_past_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedule_task_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_task_id" uuid NOT NULL,
	"name" text NOT NULL,
	"counts_from" "counts_from" NOT NULL,
	"day" integer NOT NULL,
	"until_day" integer,
	"every_days" integer,
	"check_in" "check_in" NOT NULL,
	"used_until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "run_past_schedules" ADD CONSTRAINT "run_past_schedules_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_past_schedules" ADD CONSTRAINT "run_past_schedules_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_task_versions" ADD CONSTRAINT "schedule_task_versions_schedule_task_id_schedule_tasks_id_fk" FOREIGN KEY ("schedule_task_id") REFERENCES "public"."schedule_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "run_past_schedules_run_id_index" ON "run_past_schedules" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "schedule_task_versions_task_id_index" ON "schedule_task_versions" USING btree ("schedule_task_id");