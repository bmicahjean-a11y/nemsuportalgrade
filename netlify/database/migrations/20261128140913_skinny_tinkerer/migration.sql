CREATE TABLE "approved_teachers" (
	"email" text PRIMARY KEY,
	"approved_by" uuid NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL
);
