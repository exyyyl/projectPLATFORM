CREATE TYPE "FileCleanupStatus" AS ENUM (
  'pending',
  'processing',
  'completed',
  'cancelled',
  'failed'
);

ALTER TABLE "courses"
ADD COLUMN "discipline_name_snapshot" TEXT,
ADD COLUMN "teacher_name_snapshot" TEXT;

ALTER TABLE "course_groups"
ADD COLUMN "group_name_snapshot" TEXT,
ADD COLUMN "teacher_name_snapshot" TEXT;

UPDATE "courses" AS "course"
SET
  "discipline_name_snapshot" = "discipline"."name",
  "teacher_name_snapshot" = "teacher"."full_name"
FROM "disciplines" AS "discipline", "users" AS "teacher"
WHERE "course"."discipline_id" = "discipline"."id"
  AND "course"."teacher_id" = "teacher"."id";

UPDATE "course_groups" AS "course_group"
SET
  "group_name_snapshot" = "group"."name",
  "teacher_name_snapshot" = "teacher"."full_name"
FROM "teaching_assignments" AS "assignment",
     "groups" AS "group",
     "users" AS "teacher"
WHERE "course_group"."teaching_assignment_id" = "assignment"."id"
  AND "assignment"."group_id" = "group"."id"
  AND "assignment"."teacher_id" = "teacher"."id";

ALTER TABLE "courses"
DROP CONSTRAINT "courses_discipline_id_fkey",
ADD CONSTRAINT "courses_discipline_id_fkey"
FOREIGN KEY ("discipline_id") REFERENCES "disciplines"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "course_groups"
DROP CONSTRAINT "course_groups_teaching_assignment_id_fkey",
ADD CONSTRAINT "course_groups_teaching_assignment_id_fkey"
FOREIGN KEY ("teaching_assignment_id") REFERENCES "teaching_assignments"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "file_cleanup_tasks" (
  "id" SERIAL NOT NULL,
  "file_path" TEXT NOT NULL,
  "status" "FileCleanupStatus" NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "delete_after" TIMESTAMP(3) NOT NULL,
  "processing_at" TIMESTAMP(3),
  "last_attempt_at" TIMESTAMP(3),
  "last_error" TEXT,
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "file_cleanup_tasks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "file_cleanup_tasks_file_path_key"
ON "file_cleanup_tasks"("file_path");

CREATE INDEX "file_cleanup_tasks_status_delete_after_idx"
ON "file_cleanup_tasks"("status", "delete_after");
