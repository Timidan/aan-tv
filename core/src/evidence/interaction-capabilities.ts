import { Type, type Static } from '@sinclair/typebox';

function unavailableCapabilitySchema(
  capabilityKey: string,
  reasonCode: 'source_not_exposed' | 'source_not_populated',
) {
  return Type.Object({
    state: Type.Literal('unavailable'),
    value: Type.Null(),
    capability_key: Type.Literal(capabilityKey),
    reason_code: Type.Literal(reasonCode),
  }, { additionalProperties: false });
}

export const InteractionCapabilitiesSchema = Type.Object({
  method: unavailableCapabilitySchema('interaction.method', 'source_not_populated'),
  value_paid_raw: unavailableCapabilitySchema('interaction.value', 'source_not_populated'),
  payload: unavailableCapabilitySchema('interaction.payload', 'source_not_exposed'),
  reply_reference: unavailableCapabilitySchema(
    'interaction.reply_reference',
    'source_not_exposed',
  ),
  outcome: unavailableCapabilitySchema('interaction.outcome', 'source_not_exposed'),
  causality: unavailableCapabilitySchema('interaction.causality', 'source_not_exposed'),
}, { additionalProperties: false });

export type InteractionCapabilities = Static<typeof InteractionCapabilitiesSchema>;

export function unavailableInteractionCapabilities(): InteractionCapabilities {
  return {
    method: {
      state: 'unavailable', value: null,
      capability_key: 'interaction.method', reason_code: 'source_not_populated',
    },
    value_paid_raw: {
      state: 'unavailable', value: null,
      capability_key: 'interaction.value', reason_code: 'source_not_populated',
    },
    payload: {
      state: 'unavailable', value: null,
      capability_key: 'interaction.payload', reason_code: 'source_not_exposed',
    },
    reply_reference: {
      state: 'unavailable', value: null,
      capability_key: 'interaction.reply_reference', reason_code: 'source_not_exposed',
    },
    outcome: {
      state: 'unavailable', value: null,
      capability_key: 'interaction.outcome', reason_code: 'source_not_exposed',
    },
    causality: {
      state: 'unavailable', value: null,
      capability_key: 'interaction.causality', reason_code: 'source_not_exposed',
    },
  };
}
