import { Type, type Static } from '@sinclair/typebox';

export const AvailabilityReasonCodeSchema = Type.Union([
  Type.Literal('source_not_exposed'),
  Type.Literal('source_not_populated'),
  Type.Literal('idl_unverified'),
  Type.Literal('not_applicable'),
  Type.Literal('ambiguous'),
  Type.Literal('adapter_error'),
]);

export type AvailabilityReasonCode = Static<typeof AvailabilityReasonCodeSchema>;
