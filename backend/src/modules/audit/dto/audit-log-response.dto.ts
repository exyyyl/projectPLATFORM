import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AuditActorResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'admin@demo.local' })
  email: string;

  @ApiProperty({ example: 'Администратор' })
  fullName: string;
}

export class AuditLogResponseDto {
  @ApiProperty({ example: 15 })
  id: number;

  @ApiProperty({ example: 1 })
  tenantId: number;

  @ApiPropertyOptional({ example: 1, nullable: true })
  userId: number | null;

  @ApiProperty({ example: 'admin.users.create' })
  action: string;

  @ApiProperty({ example: 'User' })
  entity: string;

  @ApiPropertyOptional({ example: 25, nullable: true })
  entityId: number | null;

  @ApiPropertyOptional({ example: '127.0.0.1', nullable: true })
  ip: string | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  metadata: object | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiPropertyOptional({ type: AuditActorResponseDto, nullable: true })
  user: AuditActorResponseDto | null;
}

class AuditPaginationResponseDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 50 })
  limit: number;

  @ApiProperty({ example: 120 })
  total: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AuditLogsPageResponseDto {
  @ApiProperty({ type: [AuditLogResponseDto] })
  items: AuditLogResponseDto[];

  @ApiProperty({ type: AuditPaginationResponseDto })
  pagination: AuditPaginationResponseDto;
}
