import { sql } from "drizzle-orm";
import { batches, phenos } from "@/db/schema";
import { PHENO_EDIT_START } from "../strains/pheno-use";
import { WITH_ALL_BATCHES, WITH_WHOLE_POP } from "./batch-edit";

/**
 * True if the seed pop this batch came from also made the pheno it's on (T62), in a query that joins
 * both. They were saved together, so they have the same time. Everything in an import has the same
 * time too, so a batch that was changed to a pheno other plants were already on doesn't count.
 * On the server only.
 */
export const isPopsPheno = sql<boolean>`(${batches.seedPopId} IS NOT NULL AND ${batches.createdAt} = ${phenos.createdAt} AND NOT (
  EXISTS (
    SELECT 1 FROM events AS edit WHERE edit.batch_id = ${batches.id} AND edit.type::text = 'edited'
      AND starts_with(edit.notes, ${PHENO_EDIT_START}) AND strpos(split_part(edit.notes, chr(10), 1), ${WITH_WHOLE_POP}) = 0
      AND strpos(split_part(edit.notes, chr(10), 1), ${WITH_ALL_BATCHES}) = 0
  ) AND EXISTS (
    SELECT 1 FROM batches AS other WHERE other.pheno_id = ${phenos.id} AND other.created_at = ${phenos.createdAt}
      AND other.split_event_id IS NULL AND other.seed_pop_id IS DISTINCT FROM ${batches.seedPopId}
  )
))`;
