import {
  type BucketLocationConstraint,
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface S3ObjectStorageOptions {
  endPoint: string;
  port: number;
  useSSL: boolean;
  region: string;
  accessKey: string;
  secretKey: string;
}

export class S3ObjectStorage {
  private readonly client: S3Client;
  private readonly region: string;

  constructor(options: S3ObjectStorageOptions) {
    this.region = options.region;
    const protocol = options.useSSL ? 'https' : 'http';
    this.client = new S3Client({
      endpoint: `${protocol}://${options.endPoint}:${options.port}`,
      region: options.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: options.accessKey,
        secretAccessKey: options.secretKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
  }

  async bucketExists(bucket: string) {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
      return true;
    } catch (error) {
      if (
        error instanceof S3ServiceException &&
        error.$metadata.httpStatusCode === 404
      ) {
        return false;
      }
      throw error;
    }
  }

  async makeBucket(bucket: string) {
    try {
      await this.client.send(
        new CreateBucketCommand({
          Bucket: bucket,
          ...(this.region === 'us-east-1'
            ? {}
            : {
                CreateBucketConfiguration: {
                  // MinIO also accepts regions outside AWS's list.
                  LocationConstraint: this.region as BucketLocationConstraint,
                },
              }),
        }),
      );
    } catch (error) {
      if (
        !(error instanceof S3ServiceException) ||
        error.name !== 'BucketAlreadyOwnedByYou'
      ) {
        throw error;
      }
    }
  }

  async putObject(
    bucket: string,
    key: string,
    body: Buffer,
    bytes: number,
    mimeType: string,
    metadata: Record<string, string>,
  ) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentLength: bytes,
        ContentType: mimeType,
        Metadata: metadata,
      }),
    );
  }

  async removeObject(bucket: string, key: string) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key }),
    );
  }

  async removeObjects(bucket: string, keys: string[]) {
    const result = await this.client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if (result.Errors?.length) {
      throw new Error('Some storage objects could not be removed');
    }
  }

  presignedGetObject(
    bucket: string,
    key: string,
    expiresIn: number,
    contentDisposition: string,
  ) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentDisposition: contentDisposition,
      }),
      { expiresIn },
    );
  }
}
