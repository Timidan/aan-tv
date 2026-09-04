import { FlowDiagram, type FlowStage } from '@/components/instrument/FlowDiagram.tsx';
import type { MethodDocument } from '@/lib/api/developer.ts';

/**
 * The Method's instrument: the pipeline, with the version each stage ran at.
 *
 * Every stage label is fixed — the pipeline has these stages and no others —
 * and every version beside it is read from the selected Publication. The
 * diagram therefore cannot describe a Method other than the one this
 * Publication's evidence was built with.
 *
 * The flow is the order bytes move in. It is not a claim about time taken, cost
 * or reliability, and no stage is drawn larger than another.
 */
export function MethodInstrument({ method }: { readonly method: MethodDocument | null }) {
  if (method === null) {
    return (
      <p className="sec-ink">
        {'The Method document could not be read, so no pipeline is drawn and no version is '
          + 'stated. Nothing is drawn in its place.'}
      </p>
    );
  }

  const config = method.config;
  const stages: readonly FlowStage[] = [
    {
      key: 'capture',
      label: 'Capture',
      caption: 'Source bytes, hashed and kept as the input pack.',
    },
    {
      key: 'identity',
      label: 'Identity',
      caption: config.identityVersion,
    },
    {
      key: 'normalization',
      label: 'Normalization',
      caption: config.normalizationVersion,
    },
    {
      key: 'observation',
      label: 'Observation',
      caption: config.observationVersion,
    },
    {
      key: 'trace',
      label: 'Trace',
      caption: config.traceVersion,
    },
    {
      key: 'explanation',
      label: 'Explanation',
      caption: config.explanationVersion,
    },
    {
      key: 'publication',
      label: 'Publication',
      caption: config.methodVersion,
    },
  ];

  return (
    <FlowDiagram
      stages={stages}
      caption="The pipeline, and the version each stage ran at for this Publication"
    />
  );
}
