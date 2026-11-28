CREATE TABLE "grades" (
	"id" serial PRIMARY KEY,
	"student_id" integer NOT NULL,
	"year" integer NOT NULL,
	"semester" integer NOT NULL,
	"subject" text NOT NULL,
	"score" integer NOT NULL,
	CONSTRAINT "grades_student_id_year_semester_subject_unique" UNIQUE("student_id","year","semester","subject"),
	CONSTRAINT "grade_score_range" CHECK ("score" between 0 and 100),
	CONSTRAINT "grade_semester_range" CHECK ("semester" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "login_limits" (
	"key" text PRIMARY KEY,
	"hits" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" serial PRIMARY KEY,
	"grade_id" integer NOT NULL,
	"message" text NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by" uuid
);
--> statement-breakpoint
CREATE TABLE "portal_sessions" (
	"digest" text PRIMARY KEY,
	"identity_id" uuid NOT NULL,
	"student_id" integer,
	"role" text NOT NULL,
	"name" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" serial PRIMARY KEY,
	"school_id" text NOT NULL UNIQUE,
	"identity_id" uuid UNIQUE,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "login_limits_reset_at_index" ON "login_limits" ("reset_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_review_per_grade" ON "reviews" ("grade_id") WHERE "completed_at" is null;--> statement-breakpoint
CREATE INDEX "open_reviews_in_fifo_order" ON "reviews" ("id") WHERE "completed_at" is null;--> statement-breakpoint
CREATE INDEX "portal_sessions_expires_at_index" ON "portal_sessions" ("expires_at");--> statement-breakpoint
CREATE INDEX "portal_sessions_student_id_index" ON "portal_sessions" ("student_id");--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_student_id_students_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id");--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_grade_id_grades_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id");--> statement-breakpoint
ALTER TABLE "portal_sessions" ADD CONSTRAINT "portal_sessions_student_id_students_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id");