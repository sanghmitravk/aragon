/**
 * Configures the bucket named in S3_BUCKET for this app:
 * private (Block Public Access), SSE-S3 encryption, browser CORS for presigned POST
 * uploads from CLIENT_ORIGIN, and a lifecycle rule that aborts stale multipart uploads.
 *
 *   npm run s3:setup -w server
 */
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketEncryptionCommand,
  PutBucketLifecycleConfigurationCommand,
  PutPublicAccessBlockCommand,
  type BucketLocationConstraint,
} from '@aws-sdk/client-s3';
import { env } from '../src/config/env.js';
import { s3 } from '../src/lib/s3.js';

const Bucket = env.S3_BUCKET;

async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
    console.log(`Bucket ${Bucket} exists`);
  } catch {
    console.log(`Creating bucket ${Bucket} in ${env.AWS_REGION}`);
    await s3.send(
      new CreateBucketCommand({
        Bucket,
        CreateBucketConfiguration:
          env.AWS_REGION === 'us-east-1'
            ? undefined
            : { LocationConstraint: env.AWS_REGION as BucketLocationConstraint },
      }),
    );
  }
}

async function main() {
  await ensureBucket();

  await s3.send(
    new PutPublicAccessBlockCommand({
      Bucket,
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        IgnorePublicAcls: true,
        BlockPublicPolicy: true,
        RestrictPublicBuckets: true,
      },
    }),
  );

  await s3.send(
    new PutBucketEncryptionCommand({
      Bucket,
      ServerSideEncryptionConfiguration: {
        Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }],
      },
    }),
  );

  await s3.send(
    new PutBucketCorsCommand({
      Bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: env.CLIENT_ORIGIN.split(',').map((o) => o.trim()),
            AllowedMethods: ['POST', 'GET'],
            AllowedHeaders: ['*'],
            ExposeHeaders: ['ETag'],
            MaxAgeSeconds: 3000,
          },
        ],
      },
    }),
  );

  await s3.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket,
      LifecycleConfiguration: {
        Rules: [
          {
            ID: 'abort-incomplete-multipart',
            Status: 'Enabled',
            Filter: { Prefix: '' },
            AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
          },
        ],
      },
    }),
  );

  console.log('S3 bucket configured: private, encrypted, CORS for', env.CLIENT_ORIGIN);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
