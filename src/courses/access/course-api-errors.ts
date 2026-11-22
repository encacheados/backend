import { ErrorCauses } from '../../common/swagger/api-errors.decorator';

export const INVALID_ROUTE_ID = 'Un id de la ruta no es un UUID';
export const NOT_EDITOR = 'No eres el instructor asignado al curso';
export const CONCURRENT_CHANGE = 'Otro cambio ocurrió al mismo tiempo; basta con reintentar';
export const NO_DRAFT_MESSAGE = 'El curso ya está publicado y no se puede editar';
export const NO_COURSE_ACCESS = 'No tienes acceso a este curso';
export const REVOKED_COURSE_ACCESS = 'Ya no tienes acceso a este curso';
export const ALREADY_PASSED = 'Ya aprobaste la evaluación de este curso';
export const PAST_DUE = 'El plazo del curso venció; ya no puedes rendir la evaluación';
export const ATTEMPTS_EXHAUSTED = 'No te quedan intentos para rendir la evaluación';
export const MODULES_INCOMPLETE = 'Debes completar todos los módulos antes de rendir la evaluación';
export const INCOMPLETE_ANSWERS = 'Debes responder cada pregunta de la evaluación exactamente una vez';

export const COURSE_READ_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: [
    `${NO_COURSE_ACCESS}: no eres el instructor asignado ni un colaborador con el curso asignado`,
    `${REVOKED_COURSE_ACCESS}: tuviste el curso, pero ya no estás en un equipo activo que lo tenga`,
  ],
  404: ['El curso no existe en este workspace'],
};

export const COURSE_WRITE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: [NOT_EDITOR],
  404: ['El curso no existe en este workspace'],
  409: ['El curso ya está publicado y no tiene borrador'],
};
