-- CreateTable
CREATE TABLE "module_progress" (
    "assignment_id" BIGINT NOT NULL,
    "module_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,

    CONSTRAINT "module_progress_pkey" PRIMARY KEY ("assignment_id","module_id")
);

-- CreateTable
CREATE TABLE "evaluation_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" BIGINT NOT NULL,
    "attempt_number" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMPTZ,
    "score" DECIMAL(5,2),
    "passed" BOOLEAN,

    CONSTRAINT "evaluation_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "module_progress_module_id_idx" ON "module_progress"("module_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_attempts_assignment_id_attempt_number_key" ON "evaluation_attempts"("assignment_id", "attempt_number");

-- AddForeignKey
ALTER TABLE "module_progress" ADD CONSTRAINT "fk_module_progress_assignment" FOREIGN KEY ("assignment_id") REFERENCES "course_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_progress" ADD CONSTRAINT "fk_module_progress_module" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_attempts" ADD CONSTRAINT "fk_attempts_assignment" FOREIGN KEY ("assignment_id") REFERENCES "course_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
