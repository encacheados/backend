/*
  Warnings:

  - Added the required column `instructor_id` to the `courses` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "instructor_id" UUID;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "fk_courses_instructor" FOREIGN KEY ("instructor_id", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;
