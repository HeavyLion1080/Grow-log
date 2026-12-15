CREATE TYPE "public"."strain_origin" AS ENUM('seed', 'clone');--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'sown' BEFORE 'cloned';--> statement-breakpoint
ALTER TABLE "strains" ADD COLUMN "origin" "strain_origin";