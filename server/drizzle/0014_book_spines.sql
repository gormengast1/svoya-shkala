CREATE TABLE "cover_spines" (
	"poster" text PRIMARY KEY NOT NULL,
	"colours" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
