-- Default user until logins exist. Fixed ID matches DEFAULT_USER_ID in db/schema.ts.
INSERT INTO "users" ("id", "name")
VALUES ('00000000-0000-4000-8000-000000000001', 'abdul')
ON CONFLICT ("id") DO NOTHING;
