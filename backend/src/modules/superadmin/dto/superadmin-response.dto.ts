import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SuperadminTenantResponseDto {
  @ApiProperty({ example: 2 })
  id: number;

  @ApiProperty({ example: 'Университет' })
  name: string;

  @ApiPropertyOptional({ example: 'university.example', nullable: true })
  domain: string | null;

  @ApiProperty({ example: true })
  isActive: boolean;
}

export class TenantContextStatusResponseDto {
  @ApiProperty({ example: true })
  active: boolean;

  @ApiProperty({ example: 1 })
  accountTenantId: number;

  @ApiProperty({ type: SuperadminTenantResponseDto })
  tenant: SuperadminTenantResponseDto;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  expiresAt: Date | null;
}

export class TenantContextTokenResponseDto {
  @ApiProperty({ example: '<short-lived-jwt>' })
  accessToken: string;

  @ApiProperty({ type: TenantContextStatusResponseDto })
  context: TenantContextStatusResponseDto;
}
