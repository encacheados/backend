/*
  Warnings:

  - A unique constraint covering the columns `[question_id,position]` on the table `question_options` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[course_version_id,position]` on the table `questions` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `position` to the `question_options` table without a default value. This is not possible if the table is not empty.
  - Added the required column `position` to the `questions` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "description" TEXT,
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "question_options" ADD COLUMN     "position" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "position" INTEGER NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "question_options_question_id_position_key" ON "question_options"("question_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "questions_course_version_id_position_key" ON "questions"("course_version_id", "position");
