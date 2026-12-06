import { resolveCorsOrigins } from './cors.config';

const INTEGER_RULES = {
  PORT: [1, 65_535],
  MINIO_PORT: [1, 65_535],
  MINIO_PUBLIC_PORT: [1, 65_535],
  MINIO_PRESIGNED_TTL_SEC: [30, 86_400],
  UPLOAD_HARD_MAX_FILE_SIZE_BYTES: [1_024, 104_857_600],
  UPLOAD_HARD_MAX_TOTAL_SIZE_BYTES: [1_024, 262_144_000],
  UPLOAD_HARD_MAX_FILES: [1, 10],
  MATERIAL_HARD_MAX_FILE_SIZE_BYTES: [1_024, 104_857_600],
  MATERIAL_RELEASE_WORKER_INTERVAL_MS: [1_000, 3_600_000],
  FILE_CLEANUP_WORKER_INTERVAL_MS: [1_000, 3_600_000],
  FILE_CLEANUP_GRACE_SECONDS: [60, 2_592_000],
  FILE_CLEANUP_RETRY_SECONDS: [1, 86_400],
  FILE_CLEANUP_PROCESSING_TIMEOUT_SECONDS: [30, 86_400],
  SUPERADMIN_CONTEXT_TTL_SECONDS: [60, 3_600],
  TRUST_PROXY_HOPS: [0, 10],
} as const;

const BOOLEAN_KEYS = [
  'MINIO_USE_SSL',
  'MINIO_PUBLIC_USE_SSL',
  'MATERIAL_RELEASE_WORKER_ENABLED',
  'FILE_CLEANUP_WORKER_ENABLED',
  'SWAGGER_ENABLED',
] as const;

export function validateEnvironment(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const environment = { ...raw };
  const nodeEnv = stringValue(environment.NODE_ENV) || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test or production');
  }
  environment.NODE_ENV = nodeEnv;

  requirePostgresUrl(environment);
  requireValue(environment, 'JWT_ACCESS_SECRET');
  requireValue(environment, 'JWT_REFRESH_SECRET');
  validateTokenTtl(environment.JWT_ACCESS_TTL, 'JWT_ACCESS_TTL');
  validateTokenTtl(environment.JWT_REFRESH_TTL, 'JWT_REFRESH_TTL');
  const redisUrl = stringValue(environment.REDIS_URL);
  if (redisUrl || nodeEnv === 'production') {
    validateRedisUrl(requireValue(environment, 'REDIS_URL'));
  }
  environment.REDIS_URL = redisUrl;
  const redisPrefix = stringValue(environment.REDIS_RATE_LIMIT_PREFIX);
  if (redisPrefix && !/^[a-zA-Z0-9:_-]{1,64}$/.test(redisPrefix)) {
    throw new Error('REDIS_RATE_LIMIT_PREFIX contains invalid characters');
  }
  environment.REDIS_RATE_LIMIT_PREFIX = redisPrefix || 'platform';

  for (const [key, [minimum, maximum]] of Object.entries(INTEGER_RULES)) {
    validateOptionalInteger(environment[key], key, minimum, maximum);
  }
  for (const key of BOOLEAN_KEYS)
    validateOptionalBoolean(environment[key], key);

  const bucket = stringValue(environment.MINIO_BUCKET);
  if (bucket && !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error('MINIO_BUCKET must be a valid S3 bucket name');
  }

  if (nodeEnv === 'production') validateProductionEnvironment(environment);
  return environment;
}

function validateProductionEnvironment(environment: Record<string, unknown>) {
  requireValue(environment, 'TRUST_PROXY_HOPS');
  resolveCorsOrigins({
    NODE_ENV: 'production',
    CORS_ORIGIN: stringValue(environment.CORS_ORIGIN),
  });

  const accessSecret = requireStrongSecret(environment, 'JWT_ACCESS_SECRET');
  const refreshSecret = requireStrongSecret(environment, 'JWT_REFRESH_SECRET');
  if (accessSecret === refreshSecret) {
    throw new Error('JWT access and refresh secrets must be different');
  }

  const minioAccessKey = requireValue(environment, 'MINIO_ACCESS_KEY');
  const minioSecretKey = requireValue(environment, 'MINIO_SECRET_KEY');
  if (
    minioAccessKey === 'minioadmin' ||
    minioSecretKey === 'minioadmin' ||
    /change|example|default/i.test(`${minioAccessKey}${minioSecretKey}`)
  ) {
    throw new Error('Default MinIO credentials are forbidden in production');
  }
  requireValue(environment, 'MINIO_ENDPOINT');
  requireValue(environment, 'MINIO_PUBLIC_ENDPOINT');
  requireValue(environment, 'MINIO_BUCKET');
  if (stringValue(environment.MINIO_PUBLIC_USE_SSL) !== 'true') {
    throw new Error('MINIO_PUBLIC_USE_SSL=true is required in production');
  }

  if (stringValue(environment.SWAGGER_ENABLED) === 'true') {
    requireValue(environment, 'SWAGGER_USERNAME');
    requireStrongSecret(environment, 'SWAGGER_PASSWORD');
  }
}

function requirePostgresUrl(environment: Record<string, unknown>) {
  const value = requireValue(environment, 'DATABASE_URL');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL must use postgres:// or postgresql://');
  }
}

function validateRedisUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('REDIS_URL must be a valid Redis URL');
  }
  if (
    !['redis:', 'rediss:'].includes(url.protocol) ||
    !url.hostname ||
    (url.pathname && !/^\/(?:\d+)?$/.test(url.pathname)) ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'REDIS_URL must be redis:// or rediss:// with an optional database index',
    );
  }
}

function requireStrongSecret(
  environment: Record<string, unknown>,
  key: string,
): string {
  const value = requireValue(environment, key);
  if (value.length < 32 || /change|example|default|secret/i.test(value)) {
    throw new Error(`${key} must be at least 32 non-placeholder characters`);
  }
  return value;
}

function requireValue(environment: Record<string, unknown>, key: string) {
  const value = stringValue(environment[key]);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function validateOptionalInteger(
  rawValue: unknown,
  key: string,
  minimum: number,
  maximum: number,
) {
  const value = stringValue(rawValue);
  if (!value) return;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(
      `${key} must be an integer between ${minimum} and ${maximum}`,
    );
  }
}

function validateOptionalBoolean(rawValue: unknown, key: string) {
  const value = stringValue(rawValue);
  if (value && !['true', 'false'].includes(value)) {
    throw new Error(`${key} must be true or false`);
  }
}

function validateTokenTtl(rawValue: unknown, key: string) {
  const value = stringValue(rawValue);
  if (value && !/^\d+(ms|s|m|h|d)$/.test(value)) {
    throw new Error(`${key} must look like 15m, 1h or 7d`);
  }
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
