-- CreateEnum
CREATE TYPE "ImageStatus" AS ENUM ('PENDING_UPLOAD', 'PROCESSING', 'ACCEPTED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "RejectionReason" AS ENUM ('UNSUPPORTED_FORMAT', 'FILE_TOO_SMALL', 'RESOLUTION_TOO_LOW', 'BLURRY', 'NO_FACE', 'FACE_TOO_SMALL', 'MULTIPLE_FACES', 'TOO_SIMILAR', 'DUPLICATE');

-- CreateTable
CREATE TABLE "photo_sets" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "photo_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "images" (
    "id" UUID NOT NULL,
    "photo_set_id" UUID NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(64) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64),
    "s3_key_original" TEXT NOT NULL,
    "s3_key_processed" TEXT,
    "s3_key_thumb" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "status" "ImageStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "rejection_reason" "RejectionReason",
    "rejection_message" TEXT,
    "metrics" JSONB,
    "phash" BIGINT,
    "similar_to_image_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "processed_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "images_photo_set_id_status_idx" ON "images"("photo_set_id", "status");

-- CreateIndex
CREATE INDEX "images_photo_set_id_created_at_idx" ON "images"("photo_set_id", "created_at");

-- AddForeignKey
ALTER TABLE "images" ADD CONSTRAINT "images_photo_set_id_fkey" FOREIGN KEY ("photo_set_id") REFERENCES "photo_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Partial indexes (not expressible in the Prisma schema).
-- Similarity / duplicate checks only scan the live, accepted images of one set.
CREATE INDEX "images_accepted_by_set_idx" ON "images"("photo_set_id") INCLUDE ("phash", "sha256")
  WHERE "status" = 'ACCEPTED' AND "deleted_at" IS NULL;
