import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import type { AppEnv } from '../../config/env.js';

export class MediaService {
  private readonly s3: S3Client;

  constructor(private readonly env: AppEnv) {
    this.s3 = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }

  async createAvatarUploadUrl(params: {
    userId: string;
    contentType: 'image/png' | 'image/jpeg' | 'image/webp';
    sizeBytes: number;
  }): Promise<{ uploadUrl: string; publicUrl: string; expiresAt: string }> {
    const ext =
      params.contentType === 'image/png'
        ? 'png'
        : params.contentType === 'image/webp'
          ? 'webp'
          : 'jpg';
    const objectKey = `avatars/${params.userId}/${randomUUID()}.${ext}`;

    const command = new PutObjectCommand({
      Bucket: this.env.S3_BUCKET,
      Key: objectKey,
      ContentType: params.contentType,
      ContentLength: params.sizeBytes,
    });

    const expiresIn = 300; // 5 minutes
    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn });
    const publicBase = this.env.S3_PUBLIC_ENDPOINT.replace(/\/$/, '');
    const publicUrl = `${publicBase}/${this.env.S3_BUCKET}/${objectKey}`;
    const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

    return { uploadUrl, publicUrl, expiresAt };
  }
}
