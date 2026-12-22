/**
 * Local S3 emulator for development without an AWS account.
 * Set S3_ENDPOINT=http://localhost:4569 and S3_FORCE_PATH_STYLE=true, then:  npm run dev:s3 -w server
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error s3rver ships no type declarations
import S3rver from 's3rver';

const port = Number(process.env.LOCAL_S3_PORT ?? 4569);
const bucket = process.env.S3_BUCKET ?? 'aragon-photo-upload-dev';
const origin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
const directory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.local-s3');

const cors = `<CORSConfiguration>
  <CORSRule>
    <AllowedOrigin>${origin}</AllowedOrigin>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>POST</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <MaxAgeSeconds>3000</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`;

await new S3rver({
  port,
  address: '127.0.0.1',
  directory,
  silent: true,
  configureBuckets: [{ name: bucket, configs: [cors] }],
}).run();

console.log(`Local S3 at http://localhost:${port} (bucket "${bucket}", data in ${directory})`);
