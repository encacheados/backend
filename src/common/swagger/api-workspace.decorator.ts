import { applyDecorators } from '@nestjs/common';
import { ApiSecurity } from '@nestjs/swagger';
import { WORKSPACE_SECURITY } from '../../swagger.setup';
import { ApiErrors, ErrorCauses, INVALID_TOKEN, mergeCauses } from './api-errors.decorator';

const WORKSPACE_ERRORS: ErrorCauses = {
  400: ['Falta el header X-Workspace-Id o no es un UUID'],
  401: [INVALID_TOKEN],
  403: ['No eres miembro activo del workspace'],
};

export const ApiWorkspaceErrors = (errors: ErrorCauses = {}) =>
  ApiErrors(mergeCauses(WORKSPACE_ERRORS, errors));

export const ApiWorkspace = (errors: ErrorCauses = {}) =>
  applyDecorators(
    ApiSecurity({ bearer: [], [WORKSPACE_SECURITY]: [] }),
    ApiWorkspaceErrors(errors),
  );
