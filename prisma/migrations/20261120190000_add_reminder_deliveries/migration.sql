-- CreateEnum
CREATE TYPE "reminder_kind" AS ENUM ('due_in_7_days', 'due_in_1_day', 'overdue');

-- CreateTable
CREATE TABLE "reminder_deliveries" (
    "id" BIGSERIAL NOT NULL,
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assignment_id" BIGINT NOT NULL,
    "kind" "reminder_kind" NOT NULL,
    "due_at" TIMESTAMPTZ NOT NULL,
    "sent_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reminder_deliveries_user_id_workspace_id_idx" ON "reminder_deliveries"("user_id", "workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_deliveries_assignment_id_kind_due_at_key" ON "reminder_deliveries"("assignment_id", "kind", "due_at");

-- AddForeignKey
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "fk_reminder_deliveries_user" FOREIGN KEY ("user_id", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "fk_reminder_deliveries_assignment" FOREIGN KEY ("assignment_id") REFERENCES "course_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

