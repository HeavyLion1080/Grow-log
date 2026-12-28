ALTER TABLE "phenos" ADD COLUMN "sex_seen_on" date;--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "tag" text;--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "source_on" date;--> statement-breakpoint
ALTER TABLE "phenos" ADD CONSTRAINT "phenos_tag_length" CHECK (char_length(btrim("phenos"."tag")) BETWEEN 1 AND 30);--> statement-breakpoint
ALTER TABLE "phenos" ADD CONSTRAINT "phenos_source_length" CHECK (char_length(btrim("phenos"."source")) BETWEEN 1 AND 100);