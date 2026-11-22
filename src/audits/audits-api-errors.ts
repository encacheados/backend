import { ErrorCauses } from '../common/swagger/api-errors.decorator';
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
