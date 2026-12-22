import { Ban, CheckCircle2 } from 'lucide-react';
import { Section } from './Section';

const REQUIREMENTS = [
  'Recent photos of yourself (just you, no one else in the frame)',
  'A mix of close-ups, selfies and mid-range shots',
  'Your face clearly visible, in focus and well lit',
  'Variety: different outfits, backgrounds, lighting and expressions',
  'JPG, PNG or HEIC, at least 512px on the shortest side',
];

const RESTRICTIONS = [
  'No group photos or other people in the shot',
  'No blurry, out-of-focus or heavily filtered photos',
  'No photos where your face is tiny or far from the camera',
  'No near-duplicates of the same shot',
  'No sunglasses, hats or anything covering your face',
];

export function Guidelines({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <>
      <Section
        tone="green"
        defaultOpen={defaultOpen}
        icon={<CheckCircle2 className="size-4 text-green-600" />}
        title="Photo Requirements"
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {REQUIREMENTS.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Section>
      <Section
        tone="red"
        defaultOpen={defaultOpen}
        icon={<Ban className="size-4 text-red-500" />}
        title="Photo Restrictions"
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {RESTRICTIONS.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Section>
    </>
  );
}
