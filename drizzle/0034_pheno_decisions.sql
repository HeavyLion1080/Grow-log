CREATE TABLE "pheno_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pheno_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"was_keeper" boolean NOT NULL,
	"reason" text,
	"notes" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pheno_decisions_known" CHECK ("pheno_decisions"."decision" IN ('keeper', 'candidate', 'dropped', 'undecided')),
	CONSTRAINT "pheno_decisions_reason_length" CHECK (char_length(btrim("pheno_decisions"."reason")) BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "pheno_decisions" ADD CONSTRAINT "pheno_decisions_pheno_id_phenos_id_fk" FOREIGN KEY ("pheno_id") REFERENCES "public"."phenos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pheno_decisions" ADD CONSTRAINT "pheno_decisions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pheno_decisions_pheno_id_created_at_index" ON "pheno_decisions" USING btree ("pheno_id","created_at");--> statement-breakpoint
-- What was decided stays as it was saved: a change of mind is a new row. Removing a pheno still removes them.
CREATE FUNCTION "pheno_decisions_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'a pheno decision is never changed, save a new one';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "pheno_decisions_append_only"
BEFORE UPDATE ON "pheno_decisions"
FOR EACH ROW EXECUTE FUNCTION "pheno_decisions_append_only"();
