-- Coherencia de fechas
ALTER TABLE "module_progress"
  ADD CONSTRAINT "module_progress_dates_chk"
  CHECK (completed_at IS NULL OR completed_at >= started_at);

ALTER TABLE "evaluation_attempts"
  ADD CONSTRAINT "evaluation_attempts_dates_chk"
  CHECK (submitted_at IS NULL OR submitted_at >= started_at);

-- Puntaje entre 0 y 100
ALTER TABLE "evaluation_attempts"
  ADD CONSTRAINT "evaluation_attempts_score_chk"
  CHECK (score BETWEEN 0 AND 100);

-- Número de intento positivo (el trigger corre antes del CHECK, así que el default 0 nunca llega a validarse)
ALTER TABLE "evaluation_attempts"
  ADD CONSTRAINT "evaluation_attempts_attempt_number_chk"
  CHECK (attempt_number > 0);

-- Numeración de intentos por asignación: 1, 2, 3...
CREATE OR REPLACE FUNCTION set_evaluation_attempt_number()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Bloquea la fila de la asignación para serializar intentos concurrentes de la misma asignación.
  -- NO KEY UPDATE no bloquea las FK que otras tablas tengan hacia course_assignments.
  PERFORM 1 FROM course_assignments WHERE id = NEW.assignment_id FOR NO KEY UPDATE;

  SELECT COALESCE(MAX(attempt_number), 0) + 1
    INTO NEW.attempt_number
    FROM evaluation_attempts
   WHERE assignment_id = NEW.assignment_id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_evaluation_attempts_number
BEFORE INSERT ON evaluation_attempts
FOR EACH ROW
EXECUTE FUNCTION set_evaluation_attempt_number();