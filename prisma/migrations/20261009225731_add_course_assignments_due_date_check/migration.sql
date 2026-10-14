-- La fecha límite no puede ser anterior a la asignación (si no hay due_at, no aplica)
ALTER TABLE "course_assignments"
  ADD CONSTRAINT "course_assignments_due_at_chk"
  CHECK (due_at IS NULL OR due_at >= assigned_at);