import { ErrorCauses } from '../common/swagger/api-errors.decorator';
import { INVALID_ROUTE_ID } from '../courses/access/course-api-errors';

export const CERTIFICATE_NOT_FOUND = 'Certificado no encontrado';

export const DOWNLOAD_CERTIFICATE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  404: [`${CERTIFICATE_NOT_FOUND}: no existe, es de otra persona o de otro workspace`],
};
