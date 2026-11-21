-- CreateTable
CREATE TABLE "team_courses" (
    "team_id" UUID NOT NULL,
    "course_version_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMPTZ,

    CONSTRAINT "team_courses_pkey" PRIMARY KEY ("team_id","course_version_id")
);

-- CreateIndex
CREATE INDEX "team_courses_course_version_id_idx" ON "team_courses"("course_version_id");

-- CreateIndex
CREATE INDEX "team_courses_assigned_by_workspace_id_idx" ON "team_courses"("assigned_by", "workspace_id");

-- AddForeignKey
ALTER TABLE "team_courses" ADD CONSTRAINT "fk_team_courses_team" FOREIGN KEY ("team_id", "workspace_id") REFERENCES "teams"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_courses" ADD CONSTRAINT "fk_team_courses_assigned_by" FOREIGN KEY ("assigned_by", "workspace_id") REFERENCES "users_workspaces"("user_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_courses" ADD CONSTRAINT "fk_team_courses_course_version" FOREIGN KEY ("course_version_id") REFERENCES "course_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Manual: la fecha límite no puede ser anterior a la asignación
ALTER TABLE "team_courses"
  ADD CONSTRAINT "team_courses_due_at_chk"
  CHECK (due_at IS NULL OR due_at >= assigned_at);

-- Manual: la versión de curso debe pertenecer al workspace del equipo
CREATE OR REPLACE FUNCTION check_team_course_workspace()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  course_workspace_id uuid;
BEGIN
  SELECT c.workspace_id
    INTO course_workspace_id
    FROM course_versions v
    JOIN courses c ON c.id = v.course_id
   WHERE v.id = NEW.course_version_id;

  IF FOUND AND course_workspace_id <> NEW.workspace_id THEN
    RAISE EXCEPTION 'La versión de curso % pertenece al workspace %, no al workspace % del equipo',
      NEW.course_version_id, course_workspace_id, NEW.workspace_id
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'team_courses_course_workspace_chk';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_team_courses_workspace
BEFORE INSERT OR UPDATE OF course_version_id, workspace_id ON team_courses
FOR EACH ROW
EXECUTE FUNCTION check_team_course_workspace();
