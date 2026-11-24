ALTER TABLE "audit_logs"
ADD COLUMN "tenant_id" INTEGER,
ADD COLUMN "metadata" JSONB;

UPDATE "audit_logs" AS audit
SET "tenant_id" = users."tenant_id"
FROM "users"
WHERE audit."user_id" = users."id";

CREATE INDEX "audit_logs_tenant_id_created_at_idx"
ON "audit_logs"("tenant_id", "created_at");

ALTER TABLE "audit_logs"
ADD CONSTRAINT "audit_logs_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
