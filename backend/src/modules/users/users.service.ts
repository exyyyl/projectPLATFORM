import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import type { BufferedUpload } from '../files/files.service';
import {
  AdminUsersQueryDto,
  CreateAdminUserDto,
  UpdateAdminUserDto,
  UpdateProfileDto,
} from './dto';

const userPublicSelect = {
  id: true,
  tenantId: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

const CSV_MAX_ROWS = 200;
const CSV_MAX_FILE_SIZE_BYTES = 1024 * 1024;
const CSV_REQUIRED_HEADERS = ['email', 'fullname', 'role', 'password'] as const;
const CSV_ALLOWED_HEADERS = new Set([...CSV_REQUIRED_HEADERS, 'isactive']);

/** Профиль, смена пароля, CRUD пользователя (для admin). */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findProfile(userId: number, tenantId: number) {
    return this.findActiveUser(userId, tenantId);
  }

  async updateProfile(userId: number, tenantId: number, dto: UpdateProfileDto) {
    const changes: { fullName?: string; passwordHash?: string } = {};
    const wantsPasswordChange =
      dto.currentPassword !== undefined || dto.newPassword !== undefined;

    if (dto.fullName !== undefined) {
      changes.fullName = dto.fullName;
    }

    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, isActive: true },
      select: {
        ...userPublicSelect,
        passwordHash: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException('User account is unavailable');
    }

    if (wantsPasswordChange) {
      if (!dto.currentPassword || !dto.newPassword) {
        throw new BadRequestException(
          'currentPassword and newPassword must be provided together',
        );
      }

      const currentPasswordIsValid = await bcrypt.compare(
        dto.currentPassword,
        user.passwordHash,
      );
      if (!currentPasswordIsValid) {
        throw new UnauthorizedException('Current password is invalid');
      }

      changes.passwordHash = await bcrypt.hash(dto.newPassword, 12);
    }

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException('No profile changes provided');
    }

    const updateUser = this.prisma.user.update({
      where: { id: user.id },
      data: changes,
      select: userPublicSelect,
    });

    if (changes.passwordHash === undefined) {
      return updateUser;
    }

    const [updatedUser] = await this.prisma.$transaction([
      updateUser,
      this.prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
    ]);
    return updatedUser;
  }

  async findAll(tenantId: number, query: AdminUsersQueryDto) {
    const where: Prisma.UserWhereInput = {
      tenantId,
      role: query.role,
      isActive:
        query.isActive === undefined
          ? undefined
          : query.isActive === 'true' || query.isActive === '1',
      ...(query.search
        ? {
            OR: [
              {
                email: {
                  contains: query.search,
                  mode: Prisma.QueryMode.insensitive,
                },
              },
              {
                fullName: {
                  contains: query.search,
                  mode: Prisma.QueryMode.insensitive,
                },
              },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userPublicSelect,
        orderBy: { id: 'asc' },
        skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  findOneForAdmin(userId: number, tenantId: number) {
    return this.findTenantUser(userId, tenantId);
  }

  async createForAdmin(
    tenantId: number,
    actorRole: UserRole,
    dto: CreateAdminUserDto,
  ) {
    if (dto.role === UserRole.superadmin && actorRole !== UserRole.superadmin) {
      throw new ForbiddenException('Only a superadmin can create a superadmin');
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      return await this.prisma.user.create({
        data: {
          tenantId,
          email: dto.email,
          fullName: dto.fullName,
          passwordHash,
          role: dto.role,
          isActive: dto.isActive ?? true,
        },
        select: userPublicSelect,
      });
    } catch (error) {
      this.rethrowUserWriteError(error);
    }
  }

  async importForAdmin(
    tenantId: number,
    actorRole: UserRole,
    file?: BufferedUpload,
  ) {
    this.validateCsvFile(file);
    const rows = this.parseCsv(file.buffer.toString('utf8'));
    const users = await this.validateCsvRows(rows, actorRole);
    const emails = users.map((user) => user.email);
    const existingUsers = await this.prisma.user.findMany({
      where: { tenantId, email: { in: emails } },
      select: { email: true },
    });
    if (existingUsers.length > 0) {
      throw new ConflictException({
        message: 'Some CSV emails already exist in this tenant',
        emails: existingUsers.map((user) => user.email).sort(),
      });
    }

    const data: Prisma.UserCreateManyInput[] = [];
    for (let offset = 0; offset < users.length; offset += 4) {
      const batch = users.slice(offset, offset + 4);
      const hashedBatch = await Promise.all(
        batch.map(async (user) => ({
          tenantId,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          isActive: user.isActive ?? true,
          passwordHash: await bcrypt.hash(user.password, 12),
        })),
      );
      data.push(...hashedBatch);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.user.createMany({ data });
        const createdUsers = await tx.user.findMany({
          where: { tenantId, email: { in: emails } },
          select: userPublicSelect,
          orderBy: { id: 'asc' },
        });
        return { created: createdUsers.length, users: createdUsers };
      });
    } catch (error) {
      this.rethrowUserWriteError(error);
    }
  }

  async updateForAdmin(
    userId: number,
    tenantId: number,
    actorUserId: number,
    actorRole: UserRole,
    dto: UpdateAdminUserDto,
  ) {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('No user changes provided');
    }
    if (userId === actorUserId && dto.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    if (
      userId === actorUserId &&
      dto.role !== undefined &&
      dto.role !== actorRole
    ) {
      throw new BadRequestException('You cannot remove your own admin role');
    }

    if (dto.role === UserRole.superadmin && actorRole !== UserRole.superadmin) {
      throw new ForbiddenException('Only a superadmin can grant this role');
    }

    const targetUser = await this.findTenantUser(userId, tenantId);
    if (
      targetUser.role === UserRole.superadmin &&
      actorRole !== UserRole.superadmin
    ) {
      throw new ForbiddenException('Only a superadmin can edit a superadmin');
    }

    const changes: {
      email?: string;
      fullName?: string;
      passwordHash?: string;
      role?: UserRole;
      isActive?: boolean;
    } = {
      email: dto.email,
      fullName: dto.fullName,
      role: dto.role,
      isActive: dto.isActive,
    };
    if (dto.password !== undefined) {
      changes.passwordHash = await bcrypt.hash(dto.password, 12);
    }

    const updateUser = this.prisma.user.update({
      where: { id: userId },
      data: changes,
      select: userPublicSelect,
    });
    const shouldRevokeSessions =
      dto.password !== undefined ||
      dto.email !== undefined ||
      dto.role !== undefined ||
      dto.isActive === false;

    try {
      if (!shouldRevokeSessions) {
        return await updateUser;
      }

      const [updatedUser] = await this.prisma.$transaction([
        updateUser,
        this.prisma.refreshToken.deleteMany({ where: { userId } }),
      ]);
      return updatedUser;
    } catch (error) {
      this.rethrowUserWriteError(error);
    }
  }

  async deactivateForAdmin(
    userId: number,
    tenantId: number,
    actorUserId: number,
    actorRole: UserRole,
  ) {
    if (userId === actorUserId) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const targetUser = await this.findTenantUser(userId, tenantId);
    if (
      targetUser.role === UserRole.superadmin &&
      actorRole !== UserRole.superadmin
    ) {
      throw new ForbiddenException(
        'Only a superadmin can deactivate a superadmin',
      );
    }
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { isActive: false },
        select: userPublicSelect,
      }),
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
    ]);
    return user;
  }

  private async findActiveUser(userId: number, tenantId: number) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, isActive: true },
      select: userPublicSelect,
    });
    if (!user) {
      throw new UnauthorizedException('User account is unavailable');
    }

    return user;
  }

  private validateCsvFile(
    file?: BufferedUpload,
  ): asserts file is BufferedUpload {
    if (!file) {
      throw new BadRequestException('CSV file is required in field "file"');
    }
    if (file.size === 0) {
      throw new BadRequestException('CSV file is empty');
    }
    if (file.size > CSV_MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('CSV file must not exceed 1 MB');
    }
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Only .csv files are accepted');
    }
    const allowedMimeTypes = new Set([
      'text/csv',
      'text/plain',
      'application/csv',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ]);
    if (file.mimetype && !allowedMimeTypes.has(file.mimetype.toLowerCase())) {
      throw new BadRequestException('Unsupported CSV MIME type');
    }
    if (file.buffer.includes(0)) {
      throw new BadRequestException('CSV must be a UTF-8 text file');
    }
  }

  private async validateCsvRows(
    rows: string[][],
    actorRole: UserRole,
  ): Promise<CreateAdminUserDto[]> {
    if (rows.length < 2) {
      throw new BadRequestException('CSV must contain a header and data rows');
    }

    const headers = rows[0].map((header, index) =>
      (index === 0 ? header.replace(/^\uFEFF/, '') : header)
        .trim()
        .toLowerCase(),
    );
    if (new Set(headers).size !== headers.length) {
      throw new BadRequestException('CSV contains duplicate headers');
    }
    const unknownHeaders = headers.filter(
      (header) => !CSV_ALLOWED_HEADERS.has(header),
    );
    if (unknownHeaders.length > 0) {
      throw new BadRequestException({
        message: 'CSV contains unsupported headers',
        headers: unknownHeaders,
      });
    }
    const missingHeaders = CSV_REQUIRED_HEADERS.filter(
      (header) => !headers.includes(header),
    );
    if (missingHeaders.length > 0) {
      throw new BadRequestException({
        message: 'CSV is missing required headers',
        headers: missingHeaders,
      });
    }

    const dataRows = rows
      .slice(1)
      .filter((row) => row.some((value) => value.trim() !== ''));
    if (dataRows.length === 0) {
      throw new BadRequestException('CSV does not contain data rows');
    }
    if (dataRows.length > CSV_MAX_ROWS) {
      throw new BadRequestException(
        `CSV must not contain more than ${CSV_MAX_ROWS} data rows`,
      );
    }

    const errors: Array<{ row: number; messages: string[] }> = [];
    const users: CreateAdminUserDto[] = [];
    const emails = new Map<string, number>();

    for (const [index, row] of dataRows.entries()) {
      const csvRowNumber = index + 2;
      if (row.length > headers.length) {
        errors.push({
          row: csvRowNumber,
          messages: ['Row contains more values than the header'],
        });
        continue;
      }
      const values = Object.fromEntries(
        headers.map((header, column) => [header, row[column] ?? '']),
      );
      const isActive = this.parseCsvBoolean(values.isactive, csvRowNumber);
      const dto = plainToInstance(CreateAdminUserDto, {
        email: values.email,
        fullName: values.fullname,
        role: values.role,
        password: values.password,
        ...(isActive === undefined ? {} : { isActive }),
      });
      const validationErrors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      const messages = validationErrors.flatMap((error) =>
        Object.values(error.constraints ?? {}),
      );
      if (
        dto.role === UserRole.superadmin &&
        actorRole !== UserRole.superadmin
      ) {
        messages.push('Only a superadmin can import a superadmin');
      }
      const previousRow = emails.get(dto.email);
      if (previousRow !== undefined) {
        messages.push(`Email duplicates CSV row ${previousRow}`);
      }
      if (messages.length > 0) {
        errors.push({ row: csvRowNumber, messages });
        continue;
      }

      emails.set(dto.email, csvRowNumber);
      users.push(dto);
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        message: 'CSV validation failed; no users were created',
        errors,
      });
    }
    return users;
  }

  private parseCsvBoolean(value: string | undefined, row: number) {
    const normalized = value?.trim().toLowerCase();
    if (!normalized) return undefined;
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
    throw new BadRequestException({
      message: 'CSV validation failed; no users were created',
      errors: [{ row, messages: ['isActive must be true, false, 1 or 0'] }],
    });
  }

  private parseCsv(content: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;

    for (let index = 0; index < content.length; index += 1) {
      const character = content[index];
      if (quoted) {
        if (character === '"') {
          if (content[index + 1] === '"') {
            field += '"';
            index += 1;
          } else {
            quoted = false;
          }
        } else {
          field += character;
        }
        continue;
      }

      if (character === '"') {
        if (field.length > 0) {
          throw new BadRequestException('Invalid quote in CSV field');
        }
        quoted = true;
      } else if (character === ',') {
        row.push(field);
        field = '';
      } else if (character === '\n' || character === '\r') {
        if (character === '\r' && content[index + 1] === '\n') index += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += character;
      }
    }

    if (quoted) {
      throw new BadRequestException('CSV contains an unclosed quoted field');
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  private async findTenantUser(userId: number, tenantId: number) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: userPublicSelect,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  private rethrowUserWriteError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException('Email already exists in this tenant');
    }

    throw error;
  }
}
