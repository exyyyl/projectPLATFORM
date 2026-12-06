CREATE TABLE "course_template_materials" (
  "id" SERIAL NOT NULL,
  "template_id" INTEGER NOT NULL,
  "block_id" INTEGER,
  "title" TEXT NOT NULL,
  "type" "MaterialType" NOT NULL,
  "url" TEXT,
  "file_path" TEXT,
  "original_name" TEXT,
  "mime_type" TEXT,
  "size_bytes" INTEGER,
  "checksum_sha256" TEXT,
  "uploaded_by" INTEGER NOT NULL,
  "available_offset_days" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "course_template_materials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "course_template_materials_location_check" CHECK (
    ("type" = 'link' AND "url" IS NOT NULL AND "file_path" IS NULL
      AND "original_name" IS NULL AND "mime_type" IS NULL
      AND "size_bytes" IS NULL AND "checksum_sha256" IS NULL)
    OR
    ("type" = 'file' AND "url" IS NULL AND "file_path" IS NOT NULL
      AND "original_name" IS NOT NULL AND "mime_type" IS NOT NULL
      AND "size_bytes" > 0 AND "checksum_sha256" IS NOT NULL)
  ),
  CONSTRAINT "course_template_materials_offset_check" CHECK (
    "available_offset_days" IS NULL OR "available_offset_days" BETWEEN 0 AND 3660
  )
);

CREATE INDEX "course_template_materials_template_id_block_id_idx"
ON "course_template_materials"("template_id", "block_id");

ALTER TABLE "course_template_materials"
ADD CONSTRAINT "course_template_materials_template_id_fkey"
FOREIGN KEY ("template_id") REFERENCES "course_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "course_template_materials"
ADD CONSTRAINT "course_template_materials_block_id_fkey"
FOREIGN KEY ("block_id") REFERENCES "course_template_blocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "course_template_materials"
ADD CONSTRAINT "course_template_materials_uploaded_by_fkey"
FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "materials"
ADD COLUMN "original_name" TEXT,
ADD COLUMN "mime_type" TEXT,
ADD COLUMN "size_bytes" INTEGER,
ADD COLUMN "checksum_sha256" TEXT;

-- Existing installations may contain legacy file_path metadata created before
-- uploads were connected to MinIO. Preserve those rows during deploy while
-- marking their unverifiable metadata explicitly. New application writes
-- always provide real values obtained from the checked upload.
UPDATE "materials"
SET
  "original_name" = COALESCE(NULLIF(regexp_replace("file_path", '^.*/', ''), ''), 'legacy-file'),
  "mime_type" = 'application/octet-stream',
  "size_bytes" = 1,
  "checksum_sha256" = 'legacy-unverified'
WHERE "type" = 'file' AND "file_path" IS NOT NULL;

ALTER TABLE "materials"
ADD CONSTRAINT "materials_location_check" CHECK (
  ("type" = 'link' AND "url" IS NOT NULL AND "file_path" IS NULL
    AND "original_name" IS NULL AND "mime_type" IS NULL
    AND "size_bytes" IS NULL AND "checksum_sha256" IS NULL)
  OR
  ("type" = 'file' AND "url" IS NULL AND "file_path" IS NOT NULL
    AND "original_name" IS NOT NULL AND "mime_type" IS NOT NULL
    AND "size_bytes" > 0 AND "checksum_sha256" IS NOT NULL)
);
