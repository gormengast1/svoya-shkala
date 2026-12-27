CREATE TABLE "covers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"work_id" uuid NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_works" ADD COLUMN "pages" smallint;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "fantlab_id" integer;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "covers" ADD CONSTRAINT "covers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "covers" ADD CONSTRAINT "covers_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "covers_one" ON "covers" USING btree ("user_id","work_id");--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "works_openlibrary" ON "works" USING btree ("open_library_id");--> statement-breakpoint
CREATE UNIQUE INDEX "works_fantlab" ON "works" USING btree ("fantlab_id");--> statement-breakpoint
CREATE INDEX "works_added_by" ON "works" USING btree ("added_by");