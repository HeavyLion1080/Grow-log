CREATE TABLE "chore_checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"chore_id" uuid NOT NULL,
	"chore_name" text NOT NULL,
	"day" date NOT NULL,
	"is_skipped" boolean DEFAULT false NOT NULL,
	"user_id" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "chore_checks_removed_by_whom" CHECK (("chore_checks"."removed_at" IS NULL) = ("chore_checks"."removed_by" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "chores" (
	"id" uuid PRIMARY KEY NOT NULL,
	"room_id" uuid NOT NULL,
	"name" text NOT NULL,
	"every_days" integer NOT NULL,
	"first_day" date NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "chores_name_length" CHECK (char_length(btrim("chores"."name")) BETWEEN 1 AND 100),
	CONSTRAINT "chores_every_days" CHECK ("chores"."every_days" BETWEEN 1 AND 365),
	CONSTRAINT "chores_removed_by_whom" CHECK (("chores"."removed_at" IS NULL) = ("chores"."removed_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "chore_checks" ADD CONSTRAINT "chore_checks_chore_id_chores_id_fk" FOREIGN KEY ("chore_id") REFERENCES "public"."chores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_checks" ADD CONSTRAINT "chore_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_checks" ADD CONSTRAINT "chore_checks_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chores" ADD CONSTRAINT "chores_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chores" ADD CONSTRAINT "chores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chores" ADD CONSTRAINT "chores_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chore_checks_one_per_day" ON "chore_checks" USING btree ("chore_id","day") WHERE "chore_checks"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "chores_room_id_index" ON "chores" USING btree ("room_id");