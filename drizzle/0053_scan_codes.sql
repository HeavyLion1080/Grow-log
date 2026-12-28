ALTER TABLE "tables" ADD COLUMN "moved_to_table_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "scan_opens_form" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tables" ADD CONSTRAINT "tables_moved_to_table_id_tables_id_fk" FOREIGN KEY ("moved_to_table_id") REFERENCES "public"."tables"("id") ON DELETE set null ON UPDATE no action;