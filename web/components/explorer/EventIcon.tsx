import {
  IconBroadcast,
  IconCorrection,
  IconCounterparts,
  IconExchange,
  IconOutline,
  IconSeal,
} from '@/components/room/Marks.tsx';

/**
 * The mark beside an event's action.
 *
 * It stands for the kind of record the source wrote, never for an outcome: a
 * seal marks a recorded review decision, not a completed task. The action label
 * beside it is the reading; the mark is hidden from assistive technology and
 * an unfamiliar kind falls through to the neutral outline rather than borrowing
 * another kind's shape.
 */
const KIND_ICONS: readonly {
  readonly match: (kind: string) => boolean;
  readonly icon: (props: { readonly className?: string }) => React.JSX.Element;
}[] = [
  { match: (k) => k.startsWith('chat_'), icon: IconExchange },
  { match: (k) => k.includes('review'), icon: IconSeal },
  { match: (k) => k === 'participant_joined', icon: IconCounterparts },
  { match: (k) => k === 'program_message_sent', icon: IconBroadcast },
  { match: (k) => k === 'program_replaced', icon: IconCorrection },
  { match: (k) => k === 'application_permit_approved', icon: IconSeal },
];

export function EventIcon({ kind }: { readonly kind: string }) {
  const Mark = KIND_ICONS.find((entry) => entry.match(kind))?.icon ?? IconOutline;
  return <Mark className="nav-ic" />;
}
