-- Migración manual para cursos y versiones.
-- 1) npx prisma migrate dev --create-only --name add_courses
-- 2) Pegar este contenido AL FINAL del migration.sql generado (después de los CREATE TABLE)
-- 3) npx prisma migrate dev

-- CHECK constraints que Prisma no puede declarar en el schema
ALTER TABLE "course_versions"
  ADD CONSTRAINT "course_versions_passing_score_chk"
  CHECK (passing_score BETWEEN 0 AND 100);

ALTER TABLE "course_versions"
  ADD CONSTRAINT "course_versions_max_attempts_chk"
  CHECK (max_attempts > 0);

-- Numeración de versiones por curso: 1, 2, 3...
CREATE OR REPLACE FUNCTION set_course_version_number()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Bloquea la fila del curso para serializar inserciones concurrentes del mismo curso.
  -- NO KEY UPDATE no bloquea las FK que otras tablas tengan hacia courses.
  PERFORM 1 FROM courses WHERE id = NEW.course_id FOR NO KEY UPDATE;

  SELECT COALESCE(MAX(version_number), 0) + 1
    INTO NEW.version_number
    FROM course_versions
   WHERE course_id = NEW.course_id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_course_versions_number
BEFORE INSERT ON course_versions
FOR EACH ROW
EXECUTE FUNCTION set_course_version_number();