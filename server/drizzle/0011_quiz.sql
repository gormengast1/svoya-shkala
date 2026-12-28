CREATE TABLE "quiz_picks" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"picks" smallint[] DEFAULT '{}' NOT NULL,
	"score" smallint DEFAULT 0 NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	CONSTRAINT "quiz_picks_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "quizzes" (
	"day" date PRIMARY KEY NOT NULL,
	"questions" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quiz_picks" ADD CONSTRAINT "quiz_picks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_picks" ADD CONSTRAINT "quiz_picks_day_quizzes_day_fk" FOREIGN KEY ("day") REFERENCES "public"."quizzes"("day") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quiz_picks_day" ON "quiz_picks" USING btree ("day");