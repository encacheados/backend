import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UsersService } from '../users/users.service';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  const jwtService = { verifyAsync: jest.fn() };
  const reflector = { getAllAndOverride: jest.fn() };
  const usersService = { findById: jest.fn() };

  const id = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const user = { id, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };

  function contextFor(request: object): ExecutionContext {
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        { provide: JwtService, useValue: jwtService },
        { provide: Reflector, useValue: reflector },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();
    guard = moduleRef.get(JwtAuthGuard);
  });

  it('deja pasar las rutas públicas sin revisar el token', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(contextFor({ headers: {} }))).resolves.toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('deja en la request el usuario correspondiente al sub del token', async () => {
    const request: { headers: object; user?: object } = {
      headers: { authorization: 'Bearer token' },
    };
    jwtService.verifyAsync.mockResolvedValue({ sub: id });
    usersService.findById.mockResolvedValue(user);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('token');
    expect(usersService.findById).toHaveBeenCalledWith(id);
    expect(request.user).toEqual(user);
  });

  it('responde 401 si el usuario del token ya no existe', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: id });
    usersService.findById.mockResolvedValue(null);
    const request = { headers: { authorization: 'Bearer token' } };

    await expect(guard.canActivate(contextFor(request))).rejects.toThrow(
      new UnauthorizedException('El usuario del token ya no existe'),
    );
  });

  it('responde 401 si no viene el token', async () => {
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toThrow(
      new UnauthorizedException('Falta el token de acceso'),
    );
  });

  it('responde 401 si el esquema no es Bearer', async () => {
    const request = { headers: { authorization: 'Basic token' } };

    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('responde 401 si el token es inválido o expiró', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    const request = { headers: { authorization: 'Bearer token' } };

    await expect(guard.canActivate(contextFor(request))).rejects.toThrow(
      new UnauthorizedException('Token de acceso inválido o expirado'),
    );
    expect(usersService.findById).not.toHaveBeenCalled();
  });
});
