ALTER TABLE "phenos" ADD COLUMN "is_cut" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "strains" ADD COLUMN "nicknames" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "phenos" ADD CONSTRAINT "phenos_number_max" CHECK ("phenos"."number" <= 9999);--> statement-breakpoint
ALTER TABLE "strains" ADD CONSTRAINT "strains_nicknames_max" CHECK (cardinality("strains"."nicknames") <= 10);