import { validateEnvironment } from './environment.config';

const base = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  JWT_ACCESS_SECRET: 'test-access-secret',
  JWT_REFRESH_SECRET: 'test-refresh-secret',
};

describe('validateEnvironment', () => {
  it('accepts a minimal non-production environment', () => {
    expect(validateEnvironment(base)).toEqual(expect.objectContaining(base));
  });

  it('rejects invalid numeric limits', () => {
    expect(() =>
      validateEnvironment({ ...base, UPLOAD_HARD_MAX_FILES: '11' }),
    ).toThrow('UPLOAD_HARD_MAX_FILES');
  });

  it('rejects placeholder production secrets and missing CORS', () => {
    expect(() =>
      validateEnvironment({ ...base, NODE_ENV: 'production' }),
    ).toThrow();
  });

  it('accepts an explicit hardened production environment', () => {
    expect(
      validateEnvironment({
        ...base,
        NODE_ENV: 'production',
        REDIS_URL: 'rediss://redis.example.ru:6379/0',
        TRUST_PROXY_HOPS: '1',
        CORS_ORIGIN: 'https://app.example.ru,https://dashboard.example.ru',
        JWT_ACCESS_SECRET: 'a'.repeat(48),
        JWT_REFRESH_SECRET: 'b'.repeat(48),
        MINIO_ACCESS_KEY: 'platform-production-user',
        MINIO_SECRET_KEY: 'c'.repeat(48),
        MINIO_ENDPOINT: 'minio.internal',
        MINIO_PUBLIC_ENDPOINT: 'files.example.ru',
        MINIO_PUBLIC_USE_SSL: 'true',
        MINIO_BUCKET: 'platform-uploads',
      }),
    ).toEqual(expect.objectContaining({ NODE_ENV: 'production' }));
  });
});
