-- CreateEnum
CREATE TYPE "version_status" AS ENUM ('draft', 'published', 'retired');

-- CreateTable
CREATE TABLE "courses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "workspace_id" UUID NOT NULL,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "course_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL DEFAULT 0,
    "status" "version_status" NOT NULL DEFAULT 'draft',
    "passing_score" DECIMAL(5,2) NOT NULL DEFAULT 70,
    "max_attempts" INTEGER,
    "published_at" TIMESTAMPTZ,

    CONSTRAINT "course_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "courses_workspace_id_idx" ON "courses"("workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "course_versions_course_id_version_number_key" ON "course_versions"("course_id", "version_number");

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "fk_courses_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_versions" ADD CONSTRAINT "fk_course_versions_course" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
