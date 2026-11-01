/*
  Warnings:

  - A unique constraint covering the columns `[user_id,course_version_id]` on the table `course_assignments` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "course_assignments_user_id_course_version_id_key" ON "course_assignments"("user_id", "course_version_id");
