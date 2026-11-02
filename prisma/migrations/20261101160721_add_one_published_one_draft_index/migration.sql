/*
  Warnings:

  - A unique constraint covering the columns `[course_id]` on the table `course_versions` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[course_id]` on the table `course_versions` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "course_versions_one_published_uq" ON "course_versions"("course_id") WHERE ("status" = 'published');

-- CreateIndex
CREATE UNIQUE INDEX "course_versions_one_draft_uq" ON "course_versions"("course_id") WHERE ("status" = 'draft');

-- CreateIndex
CREATE INDEX "courses_instructor_id_workspace_id_idx" ON "courses"("instructor_id", "workspace_id");
