import {
  Controller,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SharpImagePipe, UploadedFileResult } from '../../common/pipes/sharp-image.pipe';

const ALLOWED_FOLDERS = new Set([
  'general',
  'documents',
  'portal',
  'material',
  'fabrication',
  'wiring',
  'installation',
  'payments',
  'service',
  'site-visit',
]);

@Controller('api/v1/uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  async uploadSingle(
    @UploadedFile() file: Express.Multer.File,
    @Query('folder') folder = 'general',
  ): Promise<UploadedFileResult> {
    if (!file) {
      throw new BadRequestException('No file uploaded.');
    }
    const safeFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'general';
    const pipe = new SharpImagePipe(safeFolder);
    return pipe.transform(file);
  }

  @Post('multiple')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  async uploadMultiple(
    @UploadedFiles() files: Express.Multer.File[],
    @Query('folder') folder = 'general',
  ): Promise<UploadedFileResult[]> {
    if (!files || files.length === 0) {
      throw new BadRequestException('No files uploaded.');
    }
    const safeFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'general';
    const pipe = new SharpImagePipe(safeFolder);
    return Promise.all(files.map((file) => pipe.transform(file)));
  }
}

