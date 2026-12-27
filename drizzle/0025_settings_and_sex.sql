CREATE TYPE "public"."pheno_sex" AS ENUM('male', 'female');--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'herm';--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "sex" "pheno_sex";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "weighed_as" "weighed_as" DEFAULT 'whole_plant' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "archives_males" boolean DEFAULT true NOT NULL;