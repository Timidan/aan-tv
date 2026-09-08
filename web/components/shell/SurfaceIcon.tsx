import {
  IconBook,
  IconBrackets,
  IconBroadcast,
  IconClock,
  IconCorrection,
  IconCounterparts,
  IconDispute,
  IconExchange,
  IconGlobe,
  IconLedger,
  IconOutline,
  IconRecompute,
} from '@/components/room/Marks.tsx';

/**
 * The mark that stands for a surface, from the vocabulary in DESIGN.md.
 *
 * A mark never carries a surface on its own: every navigation entry prints its
 * word beside it, and the mark is hidden from assistive technology. It is there
 * so a reader who has been here before finds the row by shape rather than by
 * reading five words each time.
 */
const SURFACE_ICONS: Readonly<Record<string, (props: { readonly className?: string }) => React.JSX.Element>> = {
  '/': IconBroadcast,
  '/agents': IconCounterparts,
  '/interactions': IconExchange,
  '/programs': IconLedger,
  '/network': IconGlobe,
  '/editions': IconBook,
  '/method': IconRecompute,
  '/coverage': IconOutline,
  '/status': IconClock,
  '/corrections': IconCorrection,
  '/dispute': IconDispute,
  '/developers': IconBrackets,
};

export function SurfaceIcon({ path }: { readonly path: string }) {
  const Mark = SURFACE_ICONS[path];
  return Mark === undefined ? null : <Mark className="nav-ic" />;
}
