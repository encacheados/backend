import { UserResponse } from '../users/user.response';

export class LoginResponse {
  accessToken!: string;
}

export class SignupResponse extends UserResponse {
  accessToken!: string;
}
