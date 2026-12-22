import { z } from 'zod';

export const idParams = z.object({ id: z.uuid() });

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|heic|heif)$/i;

export const createUploadsBody = z.object({
  files: z
    .array(
      z.object({
        filename: z
          .string()
          .trim()
          .min(1)
          .max(255)
          .regex(ALLOWED_EXTENSIONS, 'Only .jpg, .jpeg, .png, .heic and .heif files are allowed'),
        size: z.number().int().positive(),
        mimeType: z.string().trim().toLowerCase().max(64),
      }),
    )
    .min(1)
    .max(20),
});

export type CreateUploadsBody = z.infer<typeof createUploadsBody>;
