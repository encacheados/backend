import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LoginResponse, SignupResponse } from './auth.response';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { Public } from './public.decorator';
import { ApiErrors } from '../common/swagger/api-errors.decorator';
import { CreateUserDto } from '../users/dto/create-user.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService
  ) {}

  @ApiErrors({ 400: ['email o password faltan o no son válidos'], 401: ['Credenciales inválidas'] })
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto): Promise<LoginResponse> {
    return this.authService.login(dto);
  }

  @ApiErrors({
    400: ['Algún campo falta o no cumple sus reglas'],
    409: ['El email o el RUT ya están registrados'],
  })
  @Public()
  @Post('signup')
  signup(@Body() dto: CreateUserDto): Promise<SignupResponse> {
    return this.authService.signup(dto);
  }

}
