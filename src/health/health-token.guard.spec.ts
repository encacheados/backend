import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { HealthTokenGuard } from './health-token.guard';

describe('HealthTokenGuard', () => {
  const guard = new HealthTokenGuard();

  function contextWith(headers: Record<string, unknown>): ExecutionContext {
    return {
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    process.env.HEALTH_TOKEN = 'token-correcto';
  });

  afterEach(() => {
    delete process.env.HEALTH_TOKEN;
  });

  it('deja pasar con el token correcto', () => {
    expect(guard.canActivate(contextWith({ 'x-health-token': 'token-correcto' }))).toBe(true);
  });

  it('rechaza un token incorrecto', () => {
    expect(() => guard.canActivate(contextWith({ 'x-health-token': 'otro' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('rechaza si falta el header', () => {
    expect(() => guard.canActivate(contextWith({}))).toThrow(UnauthorizedException);
  });

  it('rechaza un header repetido', () => {
    expect(() =>
      guard.canActivate(contextWith({ 'x-health-token': ['token-correcto', 'token-correcto'] })),
    ).toThrow(UnauthorizedException);
  });

  it('rechaza todo si HEALTH_TOKEN no está configurado', () => {
    delete process.env.HEALTH_TOKEN;
    expect(() => guard.canActivate(contextWith({ 'x-health-token': '' }))).toThrow(
      UnauthorizedException,
    );
  });
});
