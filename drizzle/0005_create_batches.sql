CREATE TABLE "batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pheno_id" uuid NOT NULL,
	"label" text NOT NULL,
	"starting_plant_count" integer NOT NULL,
	"is_mother" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batches_starting_plant_count_positive" CHECK ("batches"."starting_plant_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_pheno_id_phenos_id_fk" FOREIGN KEY ("pheno_id") REFERENCES "public"."phenos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "batches_pheno_id_label_unique" ON "batches" USING btree ("pheno_id",lower("label"));