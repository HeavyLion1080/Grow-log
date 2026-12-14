CREATE TABLE "phenos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"strain_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"is_keeper" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phenos_strain_id_number_unique" UNIQUE("strain_id","number"),
	CONSTRAINT "phenos_number_positive" CHECK ("phenos"."number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "strains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"cross" text,
	"breeder" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "phenos" ADD CONSTRAINT "phenos_strain_id_strains_id_fk" FOREIGN KEY ("strain_id") REFERENCES "public"."strains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "strains_name_breeder_unique" ON "strains" USING btree (lower("name"),lower("breeder"));