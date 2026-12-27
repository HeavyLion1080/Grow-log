ALTER TABLE "phenos" ADD COLUMN "flower_days_min" integer;--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "flower_days_max" integer;--> statement-breakpoint
ALTER TABLE "phenos" ADD COLUMN "flower_days_from_seed" boolean;--> statement-breakpoint
ALTER TABLE "strains" ADD COLUMN "flower_days_min" integer;--> statement-breakpoint
ALTER TABLE "strains" ADD COLUMN "flower_days_max" integer;--> statement-breakpoint
ALTER TABLE "strains" ADD COLUMN "flower_days_from_seed" boolean;--> statement-breakpoint
ALTER TABLE "phenos" ADD CONSTRAINT "phenos_flower_days" CHECK (num_nonnulls("phenos"."flower_days_min", "phenos"."flower_days_max", "phenos"."flower_days_from_seed") IN (0, 3) AND ("phenos"."flower_days_min" IS NULL OR ("phenos"."flower_days_min" >= 20 AND "phenos"."flower_days_min" <= "phenos"."flower_days_max" AND "phenos"."flower_days_max" <= 300)));--> statement-breakpoint
ALTER TABLE "strains" ADD CONSTRAINT "strains_flower_days" CHECK (num_nonnulls("strains"."flower_days_min", "strains"."flower_days_max", "strains"."flower_days_from_seed") IN (0, 3) AND ("strains"."flower_days_min" IS NULL OR ("strains"."flower_days_min" >= 20 AND "strains"."flower_days_min" <= "strains"."flower_days_max" AND "strains"."flower_days_max" <= 300)));