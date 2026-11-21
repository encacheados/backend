-- El plazo y el equipo de un curso viven en team_courses
ALTER TABLE "course_assignments" DROP CONSTRAINT "course_assignments_due_at_chk";

-- DropForeignKey
ALTER TABLE "course_assignments" DROP CONSTRAINT "fk_assignments_team";

-- DropIndex
DROP INDEX "course_assignments_team_id_workspace_id_idx";

-- AlterTable
ALTER TABLE "course_assignments" DROP COLUMN "due_at",
DROP COLUMN "team_id";
