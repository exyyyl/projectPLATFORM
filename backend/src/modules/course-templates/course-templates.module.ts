import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { FilesModule } from '../files/files.module';
import { CourseTemplatesController } from './course-templates.controller';
import { CourseTemplatesService } from './course-templates.service';

@Module({
  imports: [
    FilesModule,
    MulterModule.register({
      storage: memoryStorage(),
      limits: { files: 1, fileSize: 26_214_400, fields: 3, parts: 4 },
    }),
  ],
  controllers: [CourseTemplatesController],
  providers: [CourseTemplatesService],
  exports: [CourseTemplatesService],
})
export class CourseTemplatesModule {}
