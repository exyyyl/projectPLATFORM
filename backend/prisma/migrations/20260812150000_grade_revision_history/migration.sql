ALTER TABLE "grades"
ADD COLUMN "current_revision" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "grade_revisions" (
  "id" SERIAL NOT NULL,
  "grade_id" INTEGER NOT NULL,
  "submission_id" INTEGER NOT NULL,
  "revision" INTEGER NOT NULL,
  "grader_id" INTEGER NOT NULL,
  "result" "GradeResult",
  "score" DECIMAL(12, 2),
  "comment" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "grade_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "grade_revisions_value_check" CHECK (
    ("score" IS NOT NULL AND "score" >= 0 AND "result" IS NULL)
    OR ("score" IS NULL AND "result" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX "grade_revisions_grade_id_revision_key"
ON "grade_revisions"("grade_id", "revision");

CREATE INDEX "grade_revisions_submission_id_created_at_idx"
ON "grade_revisions"("submission_id", "created_at");

ALTER TABLE "grade_revisions"
ADD CONSTRAINT "grade_revisions_grade_id_fkey"
FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "grade_revisions"
ADD CONSTRAINT "grade_revisions_submission_id_fkey"
FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "grade_revisions"
ADD CONSTRAINT "grade_revisions_grader_id_fkey"
FOREIGN KEY ("grader_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "grade_revisions" (
  "grade_id", "submission_id", "revision", "grader_id",
  "result", "score", "comment", "created_at"
)
SELECT
  "id", "submission_id", 1, "grader_id",
  "result", "score", "comment", "graded_at"
FROM "grades";
