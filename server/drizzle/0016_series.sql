CREATE TABLE "season_ratings" (
	"user_id" uuid NOT NULL,
	"work_id" uuid NOT NULL,
	"season" smallint NOT NULL,
	"rating2" smallint NOT NULL,
	CONSTRAINT "season_ratings_user_id_work_id_season_pk" PRIMARY KEY("user_id","work_id","season")
);
--> statement-breakpoint
ALTER TABLE "episode_marks" ADD COLUMN "watched_on" date;--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "title_en" text;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "ended" boolean;--> statement-breakpoint
ALTER TABLE "season_ratings" ADD CONSTRAINT "season_ratings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_ratings" ADD CONSTRAINT "season_ratings_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;