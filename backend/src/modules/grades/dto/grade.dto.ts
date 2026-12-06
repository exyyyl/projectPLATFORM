import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { GradeResult } from '@prisma/client';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpsertGradeDto {
  @ApiPropertyOptional({ enum: GradeResult })
  @IsOptional()
  @IsEnum(GradeResult)
  result?: GradeResult;

  @ApiPropertyOptional({ minimum: 0, maximum: 100000 })
  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  score?: number;

  @ApiPropertyOptional({ maxLength: 4000 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  comment?: string;
}
