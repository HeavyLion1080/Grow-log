CREATE TABLE "pheno_decision_voids" (
	"decision_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pheno_decision_voids" ADD CONSTRAINT "pheno_decision_voids_decision_id_pheno_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."pheno_decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pheno_decision_voids" ADD CONSTRAINT "pheno_decision_voids_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;