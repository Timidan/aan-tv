import { FlowDiagram, type FlowStage } from '@/components/instrument/FlowDiagram.tsx';

/**
 * The Dispute instrument: what happens to a submission, and where the boundary
 * between private and public falls.
 *
 * The lane on each stage is the whole point of the drawing. Everything a person
 * writes stays on the private lane and never crosses; what the operator
 * publishes starts on the evidence lane and carries none of the submission
 * behind it. Stating that as a shape is what makes the boundary checkable at a
 * glance rather than a promise buried in a paragraph.
 */

const STAGES: readonly FlowStage[] = [
  {
    key: 'write',
    label: 'You write it',
    caption: 'Which record is wrong, and why.',
    lane: 'private',
  },
  {
    key: 'intake',
    label: 'Intake receives it',
    caption: 'A separate service. Nothing enters a Publication or a feed.',
    lane: 'private',
  },
  {
    key: 'receipt',
    label: 'You get a receipt',
    caption: 'Once. It is the only way to check the submission.',
    lane: 'private',
  },
  {
    key: 'triage',
    label: 'An operator reads it',
    caption: 'Nothing about the submission is published by reading it.',
    lane: 'private',
  },
  {
    key: 'case',
    label: 'A public case, if one opens',
    caption: 'An identifier, what it is about, and its state.',
    lane: 'evidence',
  },
  {
    key: 'correction',
    label: 'A correction, if the evidence supports one',
    caption: 'Published as its own record. The original keeps its bytes.',
    lane: 'evidence',
  },
];

export function IntakeFlow() {
  return (
    <FlowDiagram
      stages={STAGES}
      caption="Where a submission goes, and where the private lane ends"
    />
  );
}
