import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { memoryStorage } from 'multer';
import {
  CurrentUser,
  JwtPayload,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AdminUserResponseDto,
  AdminUsersPageResponseDto,
  AdminUsersQueryDto,
  CreateAdminUserDto,
  ImportAdminUsersResponseDto,
  UpdateAdminUserDto,
} from '../users/dto';
import type { BufferedUpload } from '../files/files.service';
import { UsersService } from '../users/users.service';

/**
 * Админ-панель: управление пользователями.
 * URL всегда с префиксом /admin/ — только для роли admin (после включения JWT).
 */
@Roles(UserRole.admin)
@ApiTags('admin/users')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'Access token is missing or invalid',
})
@ApiForbiddenResponse({ description: 'Admin role is required' })
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List and filter users in the admin tenant' })
  @ApiOkResponse({
    description: 'Paginated users from the current tenant',
    type: AdminUsersPageResponseDto,
  })
  findAll(@CurrentUser() user: JwtPayload, @Query() query: AdminUsersQueryDto) {
    return this.usersService.findAll(user.tenantId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a user in the admin tenant' })
  @ApiCreatedResponse({
    description: 'User created',
    type: AdminUserResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid request body' })
  @ApiConflictResponse({ description: 'Email already exists in the tenant' })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateAdminUserDto) {
    return this.usersService.createForAdmin(user.tenantId, user.role, dto);
  }

  @Post('import')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { files: 1, fileSize: 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Atomically import up to 200 users from CSV' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description:
            'UTF-8 CSV with email,fullName,role,password and optional isActive',
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Every CSV row was validated and created',
    type: ImportAdminUsersResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid file, headers or rows; no users were created',
  })
  @ApiConflictResponse({
    description: 'At least one email already exists; no users were created',
  })
  importUsers(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file?: BufferedUpload,
  ) {
    return this.usersService.importForAdmin(user.tenantId, user.role, file);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one user from the admin tenant' })
  @ApiOkResponse({ description: 'User found', type: AdminUserResponseDto })
  @ApiNotFoundResponse({ description: 'User does not exist in this tenant' })
  findOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.usersService.findOneForAdmin(id, user.tenantId);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a user in the admin tenant' })
  @ApiOkResponse({ description: 'User updated', type: AdminUserResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid body or an attempt to lock the current admin out',
  })
  @ApiNotFoundResponse({ description: 'User does not exist in this tenant' })
  @ApiConflictResponse({ description: 'Email already exists in the tenant' })
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAdminUserDto,
  ) {
    return this.usersService.updateForAdmin(
      id,
      user.tenantId,
      user.id,
      user.role,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deactivate a user and revoke refresh sessions' })
  @ApiOkResponse({
    description: 'User deactivated',
    type: AdminUserResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The current admin cannot deactivate their own account',
  })
  @ApiNotFoundResponse({ description: 'User does not exist in this tenant' })
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.usersService.deactivateForAdmin(
      id,
      user.tenantId,
      user.id,
      user.role,
    );
  }
}
