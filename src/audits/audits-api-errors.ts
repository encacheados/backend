import { ADMIN_REQUIRED, ErrorCauses } from '../common/swagger/api-errors.decorator';
import { INVALID_ROUTE_ID } from '../courses/access/course-api-errors';

export const AUDIT_NOT_FOUND = 'Auditoría no encontrada';
export const AUDITOR_REQUIRED = 'Solo un auditor activo del workspace puede hacer esto';

export const LIST_AUDITS_ERRORS: ErrorCauses = {
  400: ['skip o take no son válidos'],
  403: [AUDITOR_REQUIRED],
};

export const GET_AUDIT_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: [AUDITOR_REQUIRED],
  404: [`${AUDIT_NOT_FOUND}: no existe, es de otro workspace o de otro auditor`],
};

export const AUDIT_COURSE_NOT_FOUND = 'El curso no existe en este workspace';
export const AUDITOR_NOT_ELIGIBLE = 'La persona elegida ya no es un auditor activo del workspace';
export const COURSE_NOT_PUBLISHED = 'El curso no tiene una versión publicada';
export const TEAMS_NOT_ELIGIBLE =
  'Algún equipo ya no tiene el curso asignado o no tiene colaboradores activos; recarga las opciones';

export const AUDIT_TEAMS_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: [ADMIN_REQUIRED],
  404: [AUDIT_COURSE_NOT_FOUND],
};

export const CREATE_AUDIT_ERRORS: ErrorCauses = {
  400: ['auditorId o courseId no son UUID', 'teamIds está vacío, repite ids o tiene ids inválidos'],
  403: [ADMIN_REQUIRED],
  404: [AUDIT_COURSE_NOT_FOUND],
  409: [AUDITOR_NOT_ELIGIBLE, COURSE_NOT_PUBLISHED, TEAMS_NOT_ELIGIBLE],
};
