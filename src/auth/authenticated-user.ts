import { Request } from 'express';
import { UserResponse } from '../users/user.response';

export type AuthenticatedUser = UserResponse;

export interface AccessTokenPayload {
  sub: string;
}

export type AuthenticatedRequest = Request & { user: AuthenticatedUser };
