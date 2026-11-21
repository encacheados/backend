import { ErrorCauses } from '../../common/swagger/api-errors.decorator';

export const INVALID_ROUTE_ID = 'Un id de la ruta no es un UUID';
export const NOT_EDITOR = 'No eres el instructor asignado al curso';
export const CONCURRENT_CHANGE = 'Otro cambio ocurrió al mismo tiempo; basta con reintentar';

export const COURSE_READ_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: ['No eres el instructor asignado ni un colaborador con el curso asignado'],
  404: ['El curso no existe en este workspace'],
};

export const COURSE_WRITE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  403: [NOT_EDITOR],
  404: ['El curso no existe en este workspace'],
  409: ['El curso ya está publicado y no tiene borrador'],
};
