import { TokenGuard } from '../common/token/token.guard';

export const HEALTH_TOKEN_HEADER = 'x-health-token';

export const HealthTokenGuard = TokenGuard('HEALTH_TOKEN', HEALTH_TOKEN_HEADER);
