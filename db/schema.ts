import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Seeded by migration drizzle/0001_default_user.sql. Use until logins exist.
export const DEFAULT_USER_ID = "00000000-0000-4000-8000-000000000001";

export const users = pgTable("users", {
  // Normally supplied by the app/device; the DB default is a fallback.
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
