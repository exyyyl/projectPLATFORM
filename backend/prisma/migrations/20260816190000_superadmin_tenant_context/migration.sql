CREATE TABLE "tenant_context_sessions" (
  "id" UUID NOT NULL,
  "superadmin_id" INTEGER NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tenant_context_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tenant_context_sessions_superadmin_id_revoked_at_expires_at_idx"
ON "tenant_context_sessions"("superadmin_id", "revoked_at", "expires_at");

CREATE INDEX "tenant_context_sessions_tenant_id_expires_at_idx"
ON "tenant_context_sessions"("tenant_id", "expires_at");

ALTER TABLE "tenant_context_sessions"
ADD CONSTRAINT "tenant_context_sessions_superadmin_id_fkey"
FOREIGN KEY ("superadmin_id") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tenant_context_sessions"
ADD CONSTRAINT "tenant_context_sessions_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
