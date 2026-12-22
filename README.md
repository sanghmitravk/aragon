# Aragon.ai – Photo Upload & Validation

A full-stack recreation of Aragon's "Upload photos" step. Users select or drag in multiple photos.
The browser uploads them straight to S3, and a background worker validates each one. The UI then
sorts photos into **Accepted** and **"Some Photos Didn't Meet Our Guidelines"**, giving a reason
and a "Try again" tooltip for every rejection.

| Layer       | Tech |
|-------------|------|
| Frontend    | React 19, Vite, TypeScript, Tailwind v4, TanStack Query, `useReducer`, react-dropzone, sonner, react-easy-crop |
| API         | Node 20, Express 5, zod, helmet, express-rate-limit, pino |
| Database    | PostgreSQL 16 via **Prisma** |
| Queue       | **pg-boss** (Postgres-backed jobs: retries, backoff, no Redis) |
| Storage     | **AWS S3** (presigned POST uploads, private bucket, signed GET URLs) |
| Images      | **sharp** (resize, re-encode, strip EXIF, blur math), **heic-convert** (HEIC → JPEG), **file-type** (magic bytes) |
| Face models | **@vladmandic/face-api** (SSD MobileNet v1) on `@tensorflow/tfjs-node` |

---

## Quick start

Prerequisites: Node 20+ and PostgreSQL 14+ (the similarity query uses `bit_count`).

```bash
npm install
cp server/.env.example server/.env      # then edit DATABASE_URL and the S3 settings
createdb aragon && createdb aragon_test
npm run db:migrate                       # applies prisma/migrations
```

### Option A: real AWS S3 (as the assignment specifies)

1. Create an IAM user with [`infra/iam-policy.json`](infra/iam-policy.json), replacing `YOUR_BUCKET_NAME` with your bucket name.
2. Put its keys, `AWS_REGION` and `S3_BUCKET` in `server/.env`, and leave `S3_ENDPOINT` empty.
3. Run `npm run s3:setup -w server`. This creates the bucket if needed, turns on **Block Public Access** and SSE-S3 encryption, applies browser CORS for `CLIENT_ORIGIN`, and adds a lifecycle rule. The CORS rule is also in [`infra/s3-cors.json`](infra/s3-cors.json) if you'd rather apply it by hand.
4. Run `npm run dev`. This starts the API (:4000), the worker and the client (:5173).

### Option B: fully local, no AWS account

`server/scripts/local-s3.ts` runs [s3rver](https://github.com/jamhall/s3rver), an S3-compatible
emulator that supports presigned POST uploads and CORS. Set the following in `server/.env`:

```
S3_ENDPOINT=http://localhost:4569
S3_FORCE_PATH_STYLE=true
AWS_ACCESS_KEY_ID=S3RVER
AWS_SECRET_ACCESS_KEY=S3RVER
```

Then run `npm run dev:local`, which starts S3, the API, the worker and the client. Open http://localhost:5173.

### Useful scripts

| Command | What it does |
|---|---|
| `npm test` | Server tests (validators, pipeline, API, worker against a real Postgres test DB) and client tests |
| `npm run lint` | Typecheck both packages |
| `npx tsx server/tests/fixtures.ts` | Generate the fixture images into `server/tests/fixtures/generated/` |
| `npx tsx server/scripts/smoke.ts` | End-to-end check against the running stack: uploads every fixture and prints each verdict |
| `npx tsx server/scripts/analyze.ts photo1.jpg ...` | Run the validation pipeline on local photos and print the metrics (for tuning thresholds) |
| `npx tsx server/scripts/blur-curve.ts photo.jpg` | Print blur scores for increasing Gaussian blur (for calibrating the blur threshold) |

---

## Architecture

```mermaid
sequenceDiagram
    participant UI as React app
    participant API as Express API
    participant S3 as S3
    participant DB as Postgres
    participant W as pg-boss worker
    UI->>UI: Client-side checks (type, size, slots left)
    UI->>API: POST /photo-sets/:id/images (batch metadata)
    API->>DB: Lock set, check slots, insert rows (PENDING_UPLOAD)
    API-->>UI: One presigned POST per file
    UI->>S3: Upload directly, 3 at a time, with progress
    UI->>API: POST /images/:id/complete
    API->>S3: HEAD object (exists? real size)
    API->>DB: PENDING_UPLOAD to PROCESSING, enqueue job
    W->>S3: GET original
    W->>W: Magic bytes, size, decode/HEIC, strip EXIF, thumbnail, faces, blur
    W->>S3: PUT processed.jpg and thumb.webp
    W->>DB: Lock set, similarity check, ACCEPTED or REJECTED with reason and metrics
    UI->>API: Poll GET /photo-sets/:id every 1.5s while anything is PROCESSING
```

**Why this design:**

- **Presigned uploads.** Image bytes never pass through the API. The API handles only small JSON requests and holds no state, so it scales horizontally. The browser gets real upload progress, and the 120MB files from the video are no problem.
- **Asynchronous processing.** Face detection, HEIC decoding and hashing are CPU-heavy, so they run in a separate worker process (`npm run dev:worker`) that scales independently of the API. pg-boss gives retries (3, with exponential backoff), job expiry, and a concurrency limit, all inside Postgres, so there's no Redis to operate.
- **Idempotency.**
  - `/complete` changes the row only while it is in `PENDING_UPLOAD`, and jobs carry `singletonKey = imageId`, so repeated calls are harmless.
  - The worker skips images that are deleted or already processed.
  - A job that keeps failing ends as `FAILED` after its last retry, and the UI shows that state.
- **Housekeeping.** An hourly scheduled job removes presigned uploads that were never completed.

### Repository layout

```
client/src/
  api/                      typed fetch client + XHR presigned-POST upload with progress
  lib/validation.ts         client-side format/size checks
  features/upload/
    UploadPage.tsx          layout: left panel (dropzone, file list, continue) / right panel (results)
    usePhotoSet.ts          set id in localStorage + TanStack Query polling
    uploadReducer.ts        upload queue state machine (useReducer)
    useUploadQueue.ts       validation, slot accounting, presign → S3 → complete pipeline
    components/             Dropzone, UploadingFileList, ProgressHeader, ResultSections,
                            ImageCard, ReasonTooltip, Section, Guidelines, CropModal
server/
  prisma/                   schema + migrations (incl. a partial index)
  src/api/                  app, routes, zod schemas, serializers, error handling
  src/services/             imageService (business logic for the API)
  src/worker/               index (pg-boss consumers), processImage (job), analyze, decode
  src/validators/           format, size, blur, faces, similarity: one module per rule
  src/lib/                  db, s3, queue, faceModel, logger
  src/domain/rejections.ts  rejection reasons → UI label + tooltip copy
  scripts/                  s3 setup, local S3, smoke test, tuning tools
  tests/                    vitest suites + fixture generator
infra/                      IAM policy and bucket CORS
```

---

## REST API (`/api/v1`)

| Method | Path | Description |
|---|---|---|
| `POST` | `/photo-sets` | Create an upload session. `201 { id }` |
| `GET` | `/photo-sets/:id` | Set, limits, counts by status, and images (with signed thumbnail and full-size URLs) |
| `POST` | `/photo-sets/:id/images` | Body `{ files: [{ filename, size, mimeType }] }`. Reserves slots and returns a presigned POST per file. `201` |
| `POST` | `/images/:id/complete` | Confirms the upload landed in S3 and queues processing. `202`, safe to repeat |
| `GET` | `/images/:id` | One image |
| `DELETE` | `/images/:id` | Soft-deletes the row and removes its S3 objects. `204` |
| `GET` | `/health` | Liveness check |

Errors always look like `{ "error": { "code", "message", "details?" } }`:

| Status | Code |
|---|---|
| 400 | `VALIDATION_ERROR` |
| 404 | `NOT_FOUND` |
| 409 | `IMAGE_LIMIT_REACHED` or `UPLOAD_NOT_FOUND` |
| 413 | `FILE_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 429 | `RATE_LIMITED` |

There's no login. The photo set id (a random UUID, kept in `localStorage`) acts as the user's
session. In production every route would also be scoped to the authenticated user.

---

## Data model

```
photo_sets (id uuid pk, created_at, updated_at)

images
  id uuid pk, photo_set_id uuid fk → photo_sets (cascade)
  original_filename, mime_type, size_bytes, sha256 char(64)
  s3_key_original, s3_key_processed, s3_key_thumb
  width, height
  status            enum PENDING_UPLOAD | PROCESSING | ACCEPTED | REJECTED | FAILED
  rejection_reason  enum UNSUPPORTED_FORMAT | FILE_TOO_SMALL | RESOLUTION_TOO_LOW | BLURRY | NO_FACE
                         | FACE_TOO_SMALL | MULTIPLE_FACES | TOO_SIMILAR | DUPLICATE
  rejection_message, metrics jsonb (blur score, face count/scores, face-area ratio, Hamming distance…)
  phash bigint (64-bit dHash), similar_to_image_id
  created_at, updated_at, processed_at, deleted_at (soft delete)

indexes
  (photo_set_id, status)        grouped grid + counts
  (photo_set_id, created_at)    ordering
  images_accepted_by_set_idx    partial: (photo_set_id) INCLUDE (phash, sha256)
                                WHERE status = 'ACCEPTED' AND deleted_at IS NULL
                                → the similarity scan reads only a set's accepted images, from the index
```

Query rules followed throughout:

- Select only the columns needed.
- Compute counts with `GROUP BY` rather than loading rows.
- Insert each batch with one `createMany`.
- Run the similarity search as a single SQL query that compares hashes with `bit_count(phash # $hash)`.

Slot accounting and acceptance both run inside a transaction holding a per-set
`pg_advisory_xact_lock`. This stops concurrent batches from exceeding the photo limit, and stops two
near-identical photos that finish at the same moment from both being accepted (there's a test for this).

---

## Validation rules

The worker runs the checks from cheapest to most expensive and stops at the first failure. Every
decodable image still gets a thumbnail, so rejected photos show a preview just like in the video.

| # | Rule | How it works | Default |
|---|---|---|---|
| 2 | **Format** | The real type is read from the file's **magic bytes** (`file-type`); the extension and MIME type are never trusted. HEIC/HEIF is decoded with libheif (wasm) because sharp's prebuilt binaries have no HEVC decoder. | JPG, PNG, HEIC/HEIF |
| 1 | **Too small (file size)** | Byte size of the original. | `MIN_FILE_BYTES=10240` |
| 1 | **Too small (resolution)** | Shortest side after applying EXIF orientation. | `MIN_SHORT_SIDE_PX=512` |
| 6 | **Multiple faces** | SSD MobileNet v1 on the image downscaled to 1024px; faces with confidence ≥ 0.5 are counted. If none are found, a second pass runs at full processed resolution, so distant faces are reported as "too far away" rather than "no face". | `FACE_MIN_SCORE=0.5` |
| 5 | **Face too small** | Face box area ÷ image area. | `FACE_MIN_AREA_RATIO=0.05` |
| 4 | **Blurry** | Variance of the Laplacian over the **face crop** (matching "Blurry face detected"), computed in JS because sharp's `convolve` clamps negative values. Large crops are downscaled to 256px; small ones are never enlarged. If no face is found but the whole image is blurry, the photo is rejected as `BLURRY`, because heavy blur is what stops the face detector. | `BLUR_THRESHOLD=15` |
| 3 | **Too similar** | 64-bit **dHash** compared against the set's accepted photos with a Hamming distance threshold. An exact SHA-256 match is reported as `DUPLICATE`. | `SIMILARITY_MAX_HAMMING=10` |

Photos with no face at all are rejected as `NO_FACE`. The AI headshot product needs a visible face,
and this also falls out of the face rules naturally.

**Calibration.** I measured the thresholds rather than guessing them
(`scripts/blur-curve.ts`, `scripts/analyze.ts`). On the sample portraits, in-focus faces scored
between 20 and 215, and a Gaussian blur of sigma 1.6 or more brought every one of them to 15.5 or below.
A brightness-shifted, re-compressed copy of a photo sits within a Hamming distance of 10 of the original,
while different people are far beyond it. Every threshold can be overridden with an environment variable
(`server/src/config/validation.ts`).

---

## Security

- **Storage.** The bucket is private, with Block Public Access and SSE-S3 encryption. Images are served only through signed GET URLs that expire in 5 minutes. Bucket CORS allows only the client origin.
- **Upload policy.** Every presigned POST is limited to one server-generated key (`sets/{setId}/{imageId}/original`, never the user's filename). It also requires an exact `Content-Type` from the allowlist and a `content-length-range` of 1 byte to 120MB, and it expires after 10 minutes.
- **Content checks.** The worker checks magic bytes and rejects spoofed files, such as an `.exe` renamed to `.jpg`. sharp's `limitInputPixels` (100MP) blocks decompression bombs. Only files **re-encoded** by sharp are served, and all metadata (EXIF, GPS, ICC) is stripped. The original stays private.
- **API hardening.**
  - Request bodies and parameters are validated with zod (UUID path params, a filename extension allowlist).
  - `helmet` headers, a CORS allowlist, and a 32KB JSON body limit.
  - Rate limits: 600 requests/min per IP overall, and 60/min on the upload endpoints.
  - Display filenames are cleaned of path and control characters.
- **Operations.** Secrets live only in `.env` (git-ignored; `.env.example` is committed). Requests are logged with pino. Internal errors are never exposed to clients.

---

## Frontend notes

- **State.**
  - `uploadReducer` (`useReducer`) tracks each local file through `queued`, `uploading` (with % progress), `finalizing`, `processing` and `error`.
  - TanStack Query holds the server's view, polling every 1.5s only while something is processing.
  - Once the server has a verdict, the local item is dropped and the server record (with its thumbnail) takes over.
- **Client validation.** Files are checked against an allowlist of extension plus MIME type. Chrome and Firefox report HEIC with an empty MIME type, so that case falls back to the extension. Files over 120MB or empty files are rejected, and the remaining slots are enforced. Every rejected file gets a toast explaining why.
- **Previews.** Previews appear instantly from `URL.createObjectURL` and are revoked when no longer needed. Browsers other than Safari can't render HEIC, so HEIC files show a placeholder until the server thumbnail arrives.
- **Matching the video.**
  - "Uploading..." button state and a per-file spinner list ("It can take up to 1 minute to upload").
  - "Hang tight - we're checking your photos" grid with blurred previews and spinners.
  - "X of 10" progress bar with a marker at 6.
  - Accepted (green) and rejected (red) grids with delete buttons and reason tooltips.
  - Requirements and Restrictions accordions.
  - Success toast.
  - **Crop** on "Face is too far away": crop in the browser, re-upload, replace the original. The crop modal warns if the crop would fall below 512px.

---

## Testing

`npm test` runs 56 tests:

- **Validators** (unit): magic-byte detection (including a disguised `.exe`), size and resolution, Laplacian variance, the face rules, dHash and Hamming distance, SHA-256.
- **Pipeline:** `analyzeImage` on generated fixtures for every rule and the accepted case, HEIC conversion, EXIF/orientation stripping, thumbnails for rejected images.
- **API** (supertest, real Postgres, S3 and queue replaced with fakes): presign, filename sanitising, HEIC MIME fallback, 400/413/415, slot limit (409), complete before upload (409), idempotent complete, delete, 404s.
- **Worker** (real Postgres, in-memory S3): accept, reject, exact and near duplicates, **two concurrent near-duplicates where exactly one is accepted**, deleted-image no-op, `FAILED` after retries.
- **Client:** `checkFile` / `isHeic` and the upload reducer.

Fixtures are generated from the sample photos bundled with `@vladmandic/face-api`, so no personal
photos are committed. On macOS the HEIC fixture is produced with `sips`; elsewhere the HEIC test is skipped.

---

## Trade-offs and next steps

- **Polling instead of push.** Polling is simple and robust, and costs one indexed query every 1.5s only while something is processing. Next step: Server-Sent Events fed by Postgres `LISTEN/NOTIFY` from the worker.
- **CPU-bound worker.** tfjs-node inference blocks its process, so concurrency within one process is mostly I/O overlap. To scale, run more worker processes or containers; pg-boss spreads jobs across them safely.
- **Similarity scope.** dHash catches near-duplicates (burst shots, re-saves, small edits). Catching "same outfit, same background" would need embedding similarity, for example CLIP or face descriptors with pgvector.
- **Blur threshold.** Calibrated on a small sample set. With real data I'd tune it against labelled uploads and log the metrics (they're already stored in `images.metrics`).
- **Not built:** authentication and multi-tenant scoping, a CDN or CloudFront for thumbnails, S3 multipart uploads above roughly 100MB, virus scanning, and lifecycle expiry of originals.
