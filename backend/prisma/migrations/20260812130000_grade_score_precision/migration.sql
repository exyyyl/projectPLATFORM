ALTER TABLE "grades"
ALTER COLUMN "score" TYPE DECIMAL(12, 2);

ALTER TABLE "grades"
ADD CONSTRAINT "grades_value_check" CHECK (
  ("score" IS NOT NULL AND "score" >= 0 AND "result" IS NULL)
  OR ("score" IS NULL AND "result" IS NOT NULL)
);
