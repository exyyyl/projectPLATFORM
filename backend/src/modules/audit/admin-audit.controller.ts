import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { AuditService } from './audit.service';
import { AuditLogQueryDto, AuditLogsPageResponseDto } from './dto';

@Roles(UserRole.admin)
@ApiTags('admin/audit-logs')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Access token is missing or invalid' })
@ApiForbiddenResponse({ description: 'Admin role is required' })
@Controller('admin/audit-logs')
export class AdminAuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'List successful admin mutations in this tenant' })
  @ApiOkResponse({ type: AuditLogsPageResponseDto })
  findAll(@CurrentUser() user: JwtPayload, @Query() query: AuditLogQueryDto) {
    return this.auditService.findAll(user.tenantId, query);
  }
}
