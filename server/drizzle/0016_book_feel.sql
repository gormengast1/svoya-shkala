ALTER TABLE "progress_events" ADD COLUMN "minutes" smallint;--> statement-breakpoint
ALTER TABLE "user_works" ADD COLUMN "next_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_works" ADD COLUMN "felt" text[];