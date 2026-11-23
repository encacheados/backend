-- CreateTable
CREATE TABLE "certificates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assignment_id" BIGINT NOT NULL,
    "course_id" UUID NOT NULL,
    "course_version_id" UUID NOT NULL,
    "course_title" TEXT NOT NULL,
    "holder_name" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "certificates_assignment_id_key" ON "certificates"("assignment_id");

-- CreateIndex
CREATE INDEX "certificates_user_id_workspace_id_issued_at_idx" ON "certificates"("user_id", "workspace_id", "issued_at" DESC);

-- Backfill: un certificado por cada asignación ya completada
INSERT INTO "certificates" ("workspace_id", "user_id", "assignment_id", "course_id", "course_version_id", "course_title", "holder_name", "issued_at")
SELECT ca."workspace_id", ca."user_id", ca."id", c."id", ca."course_version_id", c."title", u."name", ca."completed_at"
FROM "course_assignments" ca
JOIN "course_versions" cv ON cv."id" = ca."course_version_id"
JOIN "courses" c ON c."id" = cv."course_id"
JOIN "users" u ON u."id" = ca."user_id"
WHERE ca."status" = 'completed' AND ca."completed_at" IS NOT NULL;
