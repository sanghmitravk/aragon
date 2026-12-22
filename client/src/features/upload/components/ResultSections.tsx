import { Crop } from 'lucide-react';
import type { ServerImage } from '../../../api/types';
import type { LocalUpload } from '../uploadReducer';
import { ImageCard } from './ImageCard';
import { ReasonTooltip } from './ReasonTooltip';
import { ImageGrid, Section } from './Section';

interface ProcessingProps {
  local: LocalUpload[];
  server: ServerImage[];
  previewByImageId: Map<string, string>;
}

export function ProcessingSection({ local, server, previewByImageId }: ProcessingProps) {
  const serverIds = new Set(server.map((s) => s.id));
  const pendingLocal = local.filter((l) => l.status !== 'error' && !(l.imageId && serverIds.has(l.imageId)));
  if (pendingLocal.length + server.length === 0) return null;

  return (
    <Section
      title="Hang tight - we're checking your photos"
      subtitle="You're almost there! We're just verifying the quality of your uploads to make sure you get the best results."
    >
      <ImageGrid>
        {pendingLocal.map((l) => (
          <ImageCard key={l.localId} src={l.previewUrl} alt={l.name} processing />
        ))}
        {server.map((s) => (
          <ImageCard key={s.id} src={previewByImageId.get(s.id) ?? s.thumbnailUrl} alt={s.filename} processing />
        ))}
      </ImageGrid>
    </Section>
  );
}

interface ResultProps {
  images: ServerImage[];
  deletingIds: Set<string>;
  onDelete: (image: ServerImage) => void;
}

export function AcceptedSection({ images, deletingIds, onDelete }: ResultProps) {
  if (images.length === 0) return null;
  return (
    <Section
      tone="green"
      title="Accepted Photos"
      subtitle="These images passed our scoring test and will all be used to generate your AI photos."
    >
      <ImageGrid>
        {images.map((img) => (
          <ImageCard
            key={img.id}
            src={img.thumbnailUrl}
            alt={img.filename}
            onDelete={() => onDelete(img)}
            deleting={deletingIds.has(img.id)}
          />
        ))}
      </ImageGrid>
    </Section>
  );
}

interface RejectedProps extends ResultProps {
  acceptedCount: number;
  minAccepted: number;
  onCrop: (image: ServerImage) => void;
}

export function RejectedSection({ images, acceptedCount, minAccepted, deletingIds, onDelete, onCrop }: RejectedProps) {
  if (images.length === 0) return null;
  const missing = minAccepted - acceptedCount;
  return (
    <Section
      tone="red"
      title="Some Photos Didn't Meet Our Guidelines"
      subtitle={
        missing <= 0
          ? `You can move to the next step as you've uploaded ${acceptedCount} good photos. Replacing these is optional.`
          : `Please replace these photos. You need ${missing} more good photo${missing === 1 ? '' : 's'} to continue.`
      }
    >
      <ImageGrid>
        {images.map((img) => (
          <ImageCard
            key={img.id}
            src={img.thumbnailUrl}
            alt={img.filename}
            onDelete={() => onDelete(img)}
            deleting={deletingIds.has(img.id)}
            overlay={
              img.rejection?.reason === 'FACE_TOO_SMALL' && img.imageUrl ? (
                <button
                  type="button"
                  onClick={() => onCrop(img)}
                  className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-1 text-xs font-medium text-slate-700 shadow hover:bg-white"
                >
                  <Crop className="size-3.5" /> Crop
                </button>
              ) : null
            }
            caption={
              img.rejection ? (
                <ReasonTooltip label={img.rejection.label} message={img.rejection.message} />
              ) : (
                <ReasonTooltip
                  label="Processing failed"
                  message="We couldn't process this photo. Please delete it and try uploading it again."
                />
              )
            }
          />
        ))}
      </ImageGrid>
    </Section>
  );
}
