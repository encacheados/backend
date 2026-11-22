-- AlterTable
ALTER TABLE "compliance_audits" ADD COLUMN     "created_by_id" UUID;

-- CreateIndex
CREATE INDEX "compliance_audits_created_by_id_workspace_id_idx" ON "compliance_audits"("created_by_id", "workspace_id");

-- AddForeignKey
ALTER TABLE "compliance_audits" ADD CONSTRAINT "fk_compliance_audits_created_by" FOREIGN KEY ("created_by_id", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;
