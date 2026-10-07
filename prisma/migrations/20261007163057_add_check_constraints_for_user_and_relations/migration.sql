-- Migración manual: CHECK constraints que Prisma no puede declarar en el schema.

-- El email se guarda siempre normalizado; junto al @unique equivale al índice sobre lower(email)
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase_chk"
  CHECK (email = lower(email));

-- user_status y deactivated_at no pueden contradecirse
ALTER TABLE "users_workspaces"
  ADD CONSTRAINT "users_workspaces_status_chk"
  CHECK ((user_status = 'inactive') = (deactivated_at IS NOT NULL));

-- No se puede salir de un equipo antes de haber entrado
ALTER TABLE "team_users"
  ADD CONSTRAINT "team_users_dates_chk"
  CHECK (left_at IS NULL OR left_at >= joined_at);