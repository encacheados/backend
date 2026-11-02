-- Migración manual: la versión de curso asignada debe pertenecer al workspace de la asignación.
-- 1) npx prisma migrate dev --create-only --name add_assignment_workspace_check
--    (no hay cambios en el schema, así que Prisma genera un migration.sql vacío)
-- 2) Pegar este contenido en ese migration.sql
-- 3) npx prisma migrate dev

CREATE OR REPLACE FUNCTION check_assignment_course_workspace()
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

  -- Si la versión no existe, la FK fk_assignments_course_version rechaza la fila después
  IF FOUND AND course_workspace_id <> NEW.workspace_id THEN
    RAISE EXCEPTION 'La versión de curso % pertenece al workspace %, no al workspace % de la asignación',
      NEW.course_version_id, course_workspace_id, NEW.workspace_id
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'course_assignments_course_workspace_chk';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_course_assignments_workspace
BEFORE INSERT OR UPDATE OF course_version_id, workspace_id ON course_assignments
FOR EACH ROW
EXECUTE FUNCTION check_assignment_course_workspace();