import { S3ObjectStorage } from './s3-object-storage';

describe('S3ObjectStorage', () => {
  it('signs the existing private object path with a download name and TTL', async () => {
    const storage = new S3ObjectStorage({
      endPoint: 'files.example.test',
      port: 443,
      useSSL: true,
      region: 'us-east-1',
      accessKey: 'test-access-key',
      secretKey: 'test-secret-key',
    });
    const filename = `attachment; filename*=UTF-8''${encodeURIComponent('Отчёт.pdf')}`;
    const url = new URL(
      await storage.presignedGetObject(
        'uploads',
        'tenants/1/materials/result.pdf',
        300,
        filename,
      ),
    );

    expect(url.origin).toBe('https://files.example.test');
    expect(url.pathname).toBe('/uploads/tenants/1/materials/result.pdf');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
    expect(url.searchParams.get('response-content-disposition')).toBe(filename);
  });
});
