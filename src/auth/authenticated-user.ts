import { Request } from 'express';
import { UserResponse } from '../users/users.service';

export type AuthenticatedUser = UserResponse;

export interface AccessTokenPayload {
  sub: string;
}

export type AuthenticatedRequest = Request & { user: AuthenticatedUser };
