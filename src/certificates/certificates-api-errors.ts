import { ErrorCauses } from '../common/swagger/api-errors.decorator';
import { INVALID_ROUTE_ID } from '../courses/access/course-api-errors';
import { MAX_CERTIFICATES_PER_ZIP } from './certificate-zip';

export const CERTIFICATE_NOT_FOUND = 'Certificado no encontrado';

export const DOWNLOAD_CERTIFICATE_ERRORS: ErrorCauses = {
  400: [INVALID_ROUTE_ID],
  404: [`${CERTIFICATE_NOT_FOUND}: no existe, es de otra persona o de otro workspace`],
};

export const DOWNLOAD_CERTIFICATES_ERRORS: ErrorCauses = {
  400: [
    `certificateIds debe tener entre 1 y ${MAX_CERTIFICATES_PER_ZIP} UUID distintos`,
  ],
  404: [`${CERTIFICATE_NOT_FOUND}: alguno no existe, es de otra persona o de otro workspace`],
};
