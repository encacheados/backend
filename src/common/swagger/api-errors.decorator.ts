import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { STATUS_CODES } from 'node:http';
import { ErrorResponse } from './error.response';

export type ErrorCauses = Partial<Record<number, string[]>>;

export const INVALID_TOKEN = 'Falta el token o no es válido';
export const ADMIN_REQUIRED = 'No eres admin del workspace';

export function mergeCauses(base: ErrorCauses, extra: ErrorCauses): ErrorCauses {
  const merged: ErrorCauses = { ...base };
  for (const [status, causes] of Object.entries(extra)) {
    merged[Number(status)] = [...(causes ?? []), ...(merged[Number(status)] ?? [])];
  }
  return merged;
}

function errorExamples(statusCode: number, causes: string[]) {
  return Object.fromEntries(
    causes.map((cause) => [
      cause,
      { summary: cause, value: { statusCode, message: cause, error: STATUS_CODES[statusCode] } },
    ]),
  );
}

export const ApiErrors = (errors: ErrorCauses) =>
  applyDecorators(
    ...Object.entries(errors).map(([status, causes = []]) =>
      ApiResponse({
        status: Number(status),
        description: causes.length === 1 ? causes[0] : causes.map((cause) => `- ${cause}`).join('\n'),
        type: ErrorResponse,
        examples: errorExamples(Number(status), causes),
      }),
    ),
  );
