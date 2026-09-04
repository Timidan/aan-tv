import { FlowDiagram, type FlowStage } from '@/components/instrument/FlowDiagram.tsx';

/**
 * The Developers instrument: where bytes come from, and which interface serves
 * them.
 *
 * The stages are the path a reader can walk themselves — take the input pack,
 * pin the Method release, recompute in a clean room, compare identifiers — and
 * the lane on each one states whether it is published evidence or an
 * operational service that is never part of a Publication.
 *
 * Two interfaces are drawn as two lanes because they are two different things.
 * Intake accepts private submissions on its own base URL and is not reachable
 * from any read route, and the diagram must not let those two read as one
 * surface.
 */

const STAGES: readonly FlowStage[] = [
  {
    key: 'pack',
    label: 'Input pack',
    caption: 'Every input byte, addressed by digest.',
    lane: 'evidence',
  },
  {
    key: 'release',
    label: 'Pinned release',
    caption: 'The source commit, lockfiles and runtime that ran.',
    lane: 'evidence',
  },
  {
    key: 'recompute',
    label: 'Clean-room recompute',
    caption: 'Reads the pack and nothing else. No network.',
    lane: 'evidence',
  },
  {
    key: 'compare',
    label: 'Compare identifiers',
    caption: 'The Publication identifier is the digest of the manifest.',
    lane: 'evidence',
  },
  {
    key: 'read',
    label: 'Read interface',
    caption: 'Public, versioned, pinned to one Publication per read.',
    lane: 'operational',
  },
];

const INTAKE_STAGES: readonly FlowStage[] = [
  {
    key: 'submit',
    label: 'Submission',
    caption: 'Sent to a separate service on its own base URL.',
    lane: 'private',
  },
  {
    key: 'receipt',
    label: 'Receipt token',
    caption: 'Returned once, in a body. Never in a path.',
    lane: 'private',
  },
  {
    key: 'case',
    label: 'Public case',
    caption: 'An identifier and a state. No submitted text.',
    lane: 'evidence',
  },
];

export function InterfaceMap() {
  return (
    <div className="flow-stack">
      <FlowDiagram
        stages={STAGES}
        caption="How to stop trusting this page, in the order the steps run"
        headingId="aan-flow-verify"
      />
      <FlowDiagram
        stages={INTAKE_STAGES}
        caption="The intake interface, which no read route can reach"
        headingId="aan-flow-intake"
      />
    </div>
  );
}
