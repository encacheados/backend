import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;
  const usersService = { findCredentialsByEmail: jest.fn(), create: jest.fn() };
  const jwtService = { signAsync: jest.fn() };

  const id = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const dto = { email: 'ana@mail.cl', password: 'secreto123' };

  beforeEach(async () => {
    jest.resetAllMocks();
    jwtService.signAsync.mockResolvedValue('token');
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  describe('login', () => {
    it('devuelve un access token con el id del usuario como sub', async () => {
      usersService.findCredentialsByEmail.mockResolvedValue({ id, passHash: 'hash' });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.login(dto)).resolves.toEqual({ accessToken: 'token' });
      expect(bcrypt.compare).toHaveBeenCalledWith('secreto123', 'hash');
      expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: id });
    });

    it('responde 401 si el email no está registrado', async () => {
      usersService.findCredentialsByEmail.mockResolvedValue(null);

      await expect(service.login(dto)).rejects.toThrow(
        new UnauthorizedException('Credenciales inválidas'),
      );
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('responde 401 con el mismo mensaje si la contraseña es incorrecta', async () => {
      usersService.findCredentialsByEmail.mockResolvedValue({ id, passHash: 'hash' });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login(dto)).rejects.toThrow(
        new UnauthorizedException('Credenciales inválidas'),
      );
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('signup', () => {
    const signupDto = {
      name: 'Ana',
      email: 'ana@mail.cl',
      rut: '12345678-5',
      password: 'secreto123',
    };
    const user = { id, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };

    it('crea al usuario y devuelve sus datos con un access token', async () => {
      usersService.create.mockResolvedValue(user);

      await expect(service.signup(signupDto)).resolves.toEqual({ ...user, accessToken: 'token' });
      expect(usersService.create).toHaveBeenCalledWith(signupDto);
    });

    it('firma el access token con el id del usuario creado como sub', async () => {
      usersService.create.mockResolvedValue(user);

      await service.signup(signupDto);
      expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: id });
    });

    it('no firma un token si el usuario ya existe', async () => {
      const error = new ConflictException('Ya existe un usuario con ese email');
      usersService.create.mockRejectedValue(error);

      await expect(service.signup(signupDto)).rejects.toBe(error);
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('propaga el error si no se puede firmar el token', async () => {
      const error = new Error('firma inválida');
      usersService.create.mockResolvedValue(user);
      jwtService.signAsync.mockRejectedValue(error);

      await expect(service.signup(signupDto)).rejects.toBe(error);
    });
  });
});
