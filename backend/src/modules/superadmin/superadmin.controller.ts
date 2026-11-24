import { Body, Controller, Delete, Get, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import {
  CurrentUser,
  JwtPayload,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request';
import {
  SelectTenantContextDto,
  TenantContextStatusResponseDto,
  TenantContextTokenResponseDto,
} from './dto';
import { SuperadminService } from './superadmin.service';

@Roles(UserRole.superadmin)
@ApiTags('superadmin')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Access token or context is invalid' })
@ApiForbiddenResponse({ description: 'Superadmin role is required' })
@Controller('superadmin')
export class SuperadminController {
  constructor(private readonly superadminService: SuperadminService) {}

  @Get('tenants')
  @ApiOperation({ summary: 'List tenants available to the superadmin' })
  @ApiOkResponse({ description: 'Tenants with aggregate counts' })
  listTenants() {
    return this.superadminService.listTenants();
  }

  @Get('tenant-context')
  @ApiOperation({ summary: 'Read the current tenant context' })
  @ApiOkResponse({ type: TenantContextStatusResponseDto })
  getContext(@CurrentUser() user: JwtPayload) {
    return this.superadminService.getContext(user);
  }

  @Post('tenant-context')
  @ApiOperation({ summary: 'Enter a short-lived tenant context' })
  @ApiCreatedResponse({ type: TenantContextTokenResponseDto })
  @ApiNotFoundResponse({ description: 'Active tenant not found' })
  enterContext(
    @CurrentUser() user: JwtPayload,
    @Body() dto: SelectTenantContextDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.superadminService.enterContext(user, dto, request.ip || null);
  }

  @Delete('tenant-context')
  @ApiOperation({ summary: 'Revoke tenant context and return a base token' })
  @ApiOkResponse({ schema: { example: { accessToken: '<base-jwt>' } } })
  @ApiBadRequestResponse({ description: 'Tenant context is not active' })
  leaveContext(
    @CurrentUser() user: JwtPayload,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.superadminService.leaveContext(user, request.ip || null);
  }
}
