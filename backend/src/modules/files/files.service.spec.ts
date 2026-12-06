import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BufferedUpload, FilesService } from './files.service';

describe('FilesService upload validation', () => {
  const context = {
    tenantId: 1,
    courseId: 2,
    assignmentId: 3,
    studentId: 4,
    allowedExtensions: ['pdf'],
    maxFileSizeBytes: 5 * 1024 * 1024,
  };

  function createService(prisma: PrismaService = {} as PrismaService) {
    const service = new FilesService(prisma);
    const storage = {
      putObject: jest.fn().mockResolvedValue({ etag: 'test', versionId: null }),
      removeObjects: jest.fn().mockResolvedValue(undefined),
      removeObject: jest.fn().mockResolvedValue(undefined),
    };
    Object.assign(service as unknown as Record<string, unknown>, {
      client: storage,
      publicClient: storage,
      bucketReady: Promise.resolve(),
    });
    return { service, storage };
  }

  function upload(overrides: Partial<BufferedUpload> = {}): BufferedUpload {
    const buffer = Buffer.from('%PDF-1.7\n%%EOF');
    return {
      originalname: 'report.pdf',
      mimetype: 'application/pdf',
      size: buffer.length,
      buffer,
      ...overrides,
    };
  }

  it('uploads a PDF under a generated private object key', async () => {
    const { service, storage } = createService();
    const result = await service.uploadSubmissionFile(upload(), context);

    expect(result.filePath).toMatch(
      /^tenants\/1\/courses\/2\/assignments\/3\/students\/4\/[\w-]+\.pdf$/,
    );
    expect(result.mimeType).toBe('application/pdf');
    expect(storage.putObject).toHaveBeenCalledTimes(1);
  });

  it('uploads a course material under a generated private object key', async () => {
    const { service, storage } = createService();
    const result = await service.uploadMaterialFile(upload(), {
      tenantId: 1,
      ownerKind: 'courses',
      ownerId: 9,
    });

    expect(result.filePath).toMatch(
      /^tenants\/1\/courses\/9\/materials\/[\w-]+\.pdf$/,
    );
    expect(result.checksumSha256).toHaveLength(64);
    expect(storage.putObject).toHaveBeenCalledTimes(1);
  });

  it('rejects executable extensions even when a client claims PDF MIME', async () => {
    const { service } = createService();
    await expect(
      service.uploadSubmissionFile(upload({ originalname: 'malware.exe' }), {
        ...context,
        allowedExtensions: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a fake PDF whose content has no PDF signature', async () => {
    const { service } = createService();
    const buffer = Buffer.from('plain text');
    await expect(
      service.uploadSubmissionFile(
        upload({ buffer, size: buffer.length }),
        context,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces the assignment file-size limit', async () => {
    const { service } = createService();
    const buffer = Buffer.from('%PDF-1.7\n%%EOF');
    await expect(
      service.uploadSubmissionFile(upload({ buffer, size: buffer.length }), {
        ...context,
        maxFileSizeBytes: 5,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('physically deletes a due object only after the reference recheck', async () => {
    const now = new Date('2026-08-16T12:00:00.000Z');
    const filePath = 'tenants/1/courses/2/materials/orphan.pdf';
    const fileCleanupTask = {
      updateMany: jest
        .fn()
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([
        {
          id: 10,
          filePath,
          attempts: 0,
          deleteAfter: now,
        },
      ]),
      update: jest.fn().mockResolvedValue({}),
    };
    const prisma = {
      fileCleanupTask,
      courseTemplateMaterial: { count: jest.fn() },
      material: { count: jest.fn() },
      submissionFile: { count: jest.fn() },
      $transaction: jest.fn().mockResolvedValue([0, 0, 0]),
    } as unknown as PrismaService;
    const { service, storage } = createService(prisma);

    await expect(service.processCleanupBatch(now)).resolves.toEqual({
      scanned: 1,
      deleted: 1,
      cancelled: 0,
      failed: 0,
    });
    expect(storage.removeObject).toHaveBeenCalledWith('uploads', filePath);
    expect(fileCleanupTask.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 10 },
        data: expect.objectContaining({ status: 'completed' }),
      }),
    );
  });

  it('cancels a claimed cleanup when the object is referenced again', async () => {
    const now = new Date('2026-08-16T12:00:00.000Z');
    const fileCleanupTask = {
      updateMany: jest
        .fn()
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([
        {
          id: 11,
          filePath: 'tenants/1/templates/3/materials/shared.pdf',
          attempts: 0,
          deleteAfter: now,
        },
      ]),
      update: jest.fn().mockResolvedValue({}),
    };
    const prisma = {
      fileCleanupTask,
      courseTemplateMaterial: { count: jest.fn() },
      material: { count: jest.fn() },
      submissionFile: { count: jest.fn() },
      $transaction: jest.fn().mockResolvedValue([0, 1, 0]),
    } as unknown as PrismaService;
    const { service, storage } = createService(prisma);

    await expect(service.processCleanupBatch(now)).resolves.toEqual({
      scanned: 1,
      deleted: 0,
      cancelled: 1,
      failed: 0,
    });
    expect(storage.removeObject).not.toHaveBeenCalled();
    expect(fileCleanupTask.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 11 },
        data: expect.objectContaining({ status: 'cancelled' }),
      }),
    );
  });
});
