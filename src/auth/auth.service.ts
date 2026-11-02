import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UserResponse, UsersService } from '../users/users.service';
import { AccessTokenPayload } from './authenticated-user';
import { LoginDto } from './dto/login.dto';
import { CreateUserDto } from '../users/dto/create-user.dto';

export interface LoginResponse {
  accessToken: string;
}

export interface SignupResponse extends UserResponse {
  accessToken: string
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
    return await this.getAccessToken(credentials.id);
  }

  async signup(userData: CreateUserDto): Promise<SignupResponse> {
    const newUser = await this.usersService.create(userData);
    const token = await this.getAccessToken(newUser.id);
    return {...newUser, ...token}
  }

  private async getAccessToken(id: string): Promise<LoginResponse> {
    const payload: AccessTokenPayload = { sub: id };
    return { accessToken: await this.jwtService.signAsync(payload) };
  }
}
