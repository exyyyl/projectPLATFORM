import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  JwtPayload,
} from '../../common/decorators/current-user.decorator';
import { FilesService } from './files.service';

@ApiTags('files')
@ApiBearerAuth()
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Get(':id/download')
  @ApiOperation({ summary: 'Create a short-lived authorized download URL' })
  download(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.filesService.getSubmissionDownload(id, user);
  }

  @Get('materials/:id/download')
  @ApiOperation({
    summary: 'Create an authorized course-material download URL',
  })
  downloadMaterial(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.filesService.getMaterialDownload(id, user);
  }

  @Get('template-materials/:id/download')
  @ApiOperation({
    summary: 'Create an authorized template-material download URL',
  })
  downloadTemplateMaterial(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.filesService.getTemplateMaterialDownload(id, user);
  }
}
