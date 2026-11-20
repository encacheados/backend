import {
  CanActivate,
  ExecutionContext,
  Injectable,
  mixin,
  Type,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

export function TokenGuard(envVar: string, header: string): Type<CanActivate> {
  @Injectable()
  class MixinTokenGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const expected = process.env[envVar];
      const received = context.switchToHttp().getRequest<Request>().headers[header];

      if (!expected || typeof received !== 'string' || !sameToken(received, expected)) {
        throw new UnauthorizedException();
      }
      return true;
    }
  }
  return mixin(MixinTokenGuard);
}

// Compara los hashes para que ni el contenido ni el largo del token se filtren por el tiempo de respuesta.
function sameToken(a: string, b: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}
