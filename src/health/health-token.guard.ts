import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

export const HEALTH_TOKEN_HEADER = 'x-health-token';

@Injectable()
export class HealthTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.HEALTH_TOKEN;
    const received = context.switchToHttp().getRequest<Request>().headers[HEALTH_TOKEN_HEADER];

    if (!expected || typeof received !== 'string' || !sameToken(received, expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

// Compara los hashes para que ni el contenido ni el largo del token se filtren por el tiempo de respuesta.
function sameToken(a: string, b: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}
