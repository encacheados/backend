import { ConflictException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from './public.decorator';

describe('AuthController', () => {
  let controller: AuthController;
  const service = { login: jest.fn(), signup: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: service }],
    }).compile();
    controller = moduleRef.get(AuthController);
  });

  it('inicia sesión delegando en el servicio', async () => {
    const dto = { email: 'ana@mail.cl', password: 'secreto123' };
    service.login.mockResolvedValue({ accessToken: 'token' });

    await expect(controller.login(dto)).resolves.toEqual({ accessToken: 'token' });
    expect(service.login).toHaveBeenCalledWith(dto);
  });

  describe('signup', () => {
    const dto = {
      name: 'Ana',
      email: 'ana@mail.cl',
      rut: '12345678-5',
      password: 'secreto123',
    };

    it('registra al usuario delegando en el servicio', async () => {
      const response = {
        id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70',
        name: 'Ana',
        email: 'ana@mail.cl',
        rut: '12345678-5',
        accessToken: 'token',
      };
      service.signup.mockResolvedValue(response);

      await expect(controller.signup(dto)).resolves.toEqual(response);
      expect(service.signup).toHaveBeenCalledWith(dto);
    });

    it('propaga los errores del servicio', async () => {
      const error = new ConflictException('Ya existe un usuario con ese email');
      service.signup.mockRejectedValue(error);

      await expect(controller.signup(dto)).rejects.toBe(error);
    });

    it('no exige autenticación', () => {
      expect(new Reflector().get(IS_PUBLIC_KEY, AuthController.prototype.signup)).toBe(true);
    });
  });
});
