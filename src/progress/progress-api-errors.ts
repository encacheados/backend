import { ADMIN_REQUIRED, ErrorCauses } from '../common/swagger/api-errors.decorator';
import {
  INVALID_ROUTE_ID,
  NO_COURSE_ACCESS,
  REVOKED_COURSE_ACCESS,
} from '../courses/access/course-api-errors';

export const MODULE_NOT_IN_COURSE = 'El módulo no pertenece a la versión del curso que tienes asignada';

export const OVERDUE_READ_ONLY = 'El plazo del curso venció; solo puedes revisar el material';

const ACCESS_ERRORS = [
  `${NO_COURSE_ACCESS}: no tienes el curso asignado`,
  `${REVOKED_COURSE_ACCESS}: tuviste el curso, pero ya no estás en un equipo activo que lo tenga`,
];

export const OPEN_MODULE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: ACCESS_ERRORS,
  404: [MODULE_NOT_IN_COURSE],
};

export const CURRENT_MODULE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: ACCESS_ERRORS,
};

export const COMPLETE_MODULE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: [...ACCESS_ERRORS, `${OVERDUE_READ_ONLY}: el curso venció sin completarse`],
  404: [MODULE_NOT_IN_COURSE],
};

export const COLLABORATOR_METRICS_ERRORS: ErrorCauses = {
  400: ['userId no es un UUID'],
  403: [ADMIN_REQUIRED],
  404: ['No existe un colaborador con ese id en este workspace'],
};

export const TEAM_METRICS_ERRORS: ErrorCauses = {
  400: ['teamId no es un UUID'],
  403: [ADMIN_REQUIRED],
  404: ['No existe un equipo con ese id en este workspace'],
};
