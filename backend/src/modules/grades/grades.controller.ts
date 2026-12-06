import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CurrentUser,
  JwtPayload,
} from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { GradesService } from './grades.service';
import { UpsertGradeDto } from './dto';

@ApiTags('grades')
@ApiBearerAuth()
@Roles(UserRole.teacher, UserRole.admin)
@Controller('submissions')
export class GradesController {
  constructor(private readonly gradesService: GradesService) {}

  @Put(':id/grade')
  @ApiOperation({ summary: 'Create or correct a grade for one submission' })
  grade(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpsertGradeDto,
  ) {
    return this.gradesService.upsert(id, user, dto);
  }

  @Roles(UserRole.student, UserRole.teacher, UserRole.admin)
  @Get(':id/grade/history')
  @ApiOperation({ summary: 'Read the immutable grade revision history' })
  history(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.gradesService.history(id, user);
  }
}
