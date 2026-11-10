import { ApiSecurity } from '@nestjs/swagger';
import { WORKSPACE_SECURITY } from '../../swagger.setup';

export const ApiWorkspace = () => ApiSecurity({ bearer: [], [WORKSPACE_SECURITY]: [] });
