-- CreateEnum
CREATE TYPE "assignment_status" AS ENUM ('pending', 'in_progress', 'completed', 'expired');

-- CreateTable
CREATE TABLE "course_assignments" (
    "id" BIGSERIAL NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "course_version_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMPTZ,
    "status" "assignment_status" NOT NULL DEFAULT 'pending',
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,

    CONSTRAINT "course_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_assignments_user_id_workspace_id_idx" ON "course_assignments"("user_id", "workspace_id");

-- CreateIndex
CREATE INDEX "course_assignments_team_id_workspace_id_idx" ON "course_assignments"("team_id", "workspace_id");

-- CreateIndex
CREATE INDEX "course_assignments_assigned_by_workspace_id_idx" ON "course_assignments"("assigned_by", "workspace_id");

-- CreateIndex
CREATE INDEX "course_assignments_course_version_id_idx" ON "course_assignments"("course_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "course_assignments_user_id_course_version_id_key" ON "course_assignments"("user_id", "course_version_id");

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "fk_assignments_team" FOREIGN KEY ("team_id", "workspace_id") REFERENCES "teams"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "fk_assignments_user" FOREIGN KEY ("user_id", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "fk_assignments_assigned_by" FOREIGN KEY ("assigned_by", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "fk_assignments_course_version" FOREIGN KEY ("course_version_id") REFERENCES "course_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
