CREATE TABLE "saves" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sent" text NOT NULL,
	"answer" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
