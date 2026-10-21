import { BadRequestException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { getTenantStore } from './tenant-context';
import { TenantMiddleware } from './tenant.middleware';

const WORKSPACE_ID = '7f1c2a9e-3b4d-4c5e-8f6a-1b2c3d4e5f60';

function requestWith(headers: Request['headers']): Request {
  return { headers } as Request;
}

describe('TenantMiddleware', () => {
  const middleware = new TenantMiddleware();
  const res = {} as Response;

  it('abre el contexto con el workspace pedido en el header', () => {
    const next = jest.fn(() => getTenantStore());

    middleware.use(requestWith({ 'x-workspace-id': WORKSPACE_ID }), res, next);

    expect(next).toHaveBeenCalled();
    expect(next.mock.results[0].value).toEqual({ requestedWorkspaceId: WORKSPACE_ID });
  });

  it('abre el contexto vacío si no viene el header', () => {
    const next = jest.fn(() => getTenantStore());

    middleware.use(requestWith({}), res, next);

    expect(next.mock.results[0].value).toEqual({ requestedWorkspaceId: undefined });
  });

  it.each(['no-es-uuid', ''])('rechaza un header inválido (%p)', (value) => {
    const next = jest.fn();

    expect(() => middleware.use(requestWith({ 'x-workspace-id': value }), res, next)).toThrow(
      BadRequestException,
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('rechaza el header repetido', () => {
    const next = jest.fn();
    const req = requestWith({ 'x-workspace-id': [WORKSPACE_ID, WORKSPACE_ID] as never });

    expect(() => middleware.use(req, res, next)).toThrow(BadRequestException);
  });
});
