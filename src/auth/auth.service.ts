import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { AccessTokenPayload } from './authenticated-user';
import { LoginDto } from './dto/login.dto';

export interface LoginResponse {
  accessToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async login({ email, password }: LoginDto): Promise<LoginResponse> {
    const credentials = await this.usersService.findCredentialsByEmail(email);
    if (!credentials || !(await bcrypt.compare(password, credentials.passHash))) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const payload: AccessTokenPayload = { sub: credentials.id };
    return { accessToken: await this.jwtService.signAsync(payload) };
  }
}
