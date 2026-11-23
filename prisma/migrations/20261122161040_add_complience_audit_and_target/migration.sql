-- AlterEnum
ALTER TYPE "entity_type" ADD VALUE 'auditor';

-- AlterEnum
ALTER TYPE "user_role" ADD VALUE 'auditor';

-- CreateTable
CREATE TABLE "compliance_audits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "auditor_id" UUID NOT NULL,
    "captured_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_audit_targets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "audit_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "course_version_id" UUID NOT NULL,
    "team_name" TEXT NOT NULL,
    "course_title" TEXT NOT NULL,
    "due_at" TIMESTAMPTZ,
    "assigned" INTEGER NOT NULL,
    "completed_on_time" INTEGER NOT NULL,
    "completed_late" INTEGER NOT NULL,
    "overdue_incomplete" INTEGER NOT NULL,
    "in_progress" INTEGER NOT NULL,

    CONSTRAINT "compliance_audit_targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "compliance_audits_workspace_id_captured_at_idx" ON "compliance_audits"("workspace_id", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "compliance_audits_auditor_id_workspace_id_idx" ON "compliance_audits"("auditor_id", "workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "compliance_audits_id_workspace_id_key" ON "compliance_audits"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "compliance_audit_targets_team_id_workspace_id_idx" ON "compliance_audit_targets"("team_id", "workspace_id");

-- CreateIndex
CREATE INDEX "compliance_audit_targets_course_id_idx" ON "compliance_audit_targets"("course_id");

-- CreateIndex
CREATE INDEX "compliance_audit_targets_course_version_id_idx" ON "compliance_audit_targets"("course_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "compliance_audit_targets_audit_id_team_id_course_id_key" ON "compliance_audit_targets"("audit_id", "team_id", "course_id");

-- AddForeignKey
ALTER TABLE "compliance_audits" ADD CONSTRAINT "fk_compliance_audits_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_audits" ADD CONSTRAINT "fk_compliance_audits_auditor" FOREIGN KEY ("auditor_id", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_audit_targets" ADD CONSTRAINT "fk_compliance_audit_targets_audit" FOREIGN KEY ("audit_id", "workspace_id") REFERENCES "compliance_audits"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_audit_targets" ADD CONSTRAINT "fk_compliance_audit_targets_team" FOREIGN KEY ("team_id", "workspace_id") REFERENCES "teams"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_audit_targets" ADD CONSTRAINT "fk_compliance_audit_targets_course" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_audit_targets" ADD CONSTRAINT "fk_compliance_audit_targets_course_version" FOREIGN KEY ("course_version_id") REFERENCES "course_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
