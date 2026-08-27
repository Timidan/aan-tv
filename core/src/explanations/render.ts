import { Value } from '@sinclair/typebox/value';

import { compareExplanationClaims } from './ordering.js';
import { renderClaimTemplate } from './templates.js';
import {
  DeveloperExplanationViewSchema,
  NormalUserExplanationViewSchema,
  type DeveloperExplanationView,
  type ExplanationClaim,
  type NormalUserExplanationView,
  type RenderedSentence,
} from './types.js';

export interface ExplanationViews {
  normal_user: NormalUserExplanationView;
  developer: DeveloperExplanationView;
}

function orderedClaims(claims: readonly ExplanationClaim[]): ExplanationClaim[] {
  const ids = claims.map((claim) => claim.claim_id);
  if (claims.length === 0 || new Set(ids).size !== ids.length) {
    throw new Error('Explanation views require a non-empty unique claim set');
  }
  return [...claims].sort(compareExplanationClaims);
}

function renderMany(
  claims: readonly ExplanationClaim[],
  audience: 'normal_user' | 'developer',
): RenderedSentence[] {
  return claims.map((claim) => renderClaimTemplate(claim, audience));
}

function fallback(
  primary: readonly ExplanationClaim[],
  secondary: readonly ExplanationClaim[],
): ExplanationClaim[] {
  if (primary.length > 0) return [...primary];
  if (secondary[0]) return [secondary[0]];
  throw new Error('Explanation view had no claim available for a required section');
}

export function renderExplanationViews(input: {
  subject_kind: 'trace' | 'network_window';
  claims: readonly ExplanationClaim[];
}): ExplanationViews {
  const claims = orderedClaims(input.claims);
  const queued = claims.filter((claim) => claim.kind === 'queued_observation');
  const unknowns = claims.filter((claim) => (
    claim.kind === 'unknown_participant'
    || claim.kind === 'context_grouping'
    || claim.kind === 'expression_unavailable'
  ));
  const normalSummary = input.subject_kind === 'trace'
    ? claims.filter((claim) => (
        claim.kind === 'trace_overview'
        || claim.kind === 'fan_out'
        || claim.kind === 'fan_in'
        || claim.kind === 'directed_cycle_witness'
        || claim.kind === 'repeated_directed_pair'
        || claim.kind === 'same_declared_owner'
      ))
    : claims.filter((claim) => (
        claim.kind === 'window_summary'
        || claim.kind === 'quiet_window'
        || claim.kind === 'weak_components'
      ));
  const developerSummary = input.subject_kind === 'trace'
    ? claims.filter((claim) => claim.kind === 'trace_overview')
    : claims.filter((claim) => (
        claim.kind === 'window_summary' || claim.kind === 'quiet_window'
      ));
  const graph = claims.filter((claim) => (
    claim.kind === 'fan_out'
    || claim.kind === 'fan_in'
    || claim.kind === 'directed_cycle_witness'
    || claim.kind === 'repeated_directed_pair'
    || claim.kind === 'same_declared_owner'
    || claim.kind === 'context_grouping'
    || claim.kind === 'weak_components'
  ));
  const technical = input.subject_kind === 'trace'
    ? claims.filter((claim) => (
        claim.kind === 'trace_overview' || claim.kind === 'same_declared_owner'
      ))
    : claims.filter((claim) => (
        claim.kind === 'window_summary' || claim.kind === 'weak_components'
      ));

  const normalSummaryRequired = fallback(normalSummary, claims);
  const developerSummaryRequired = fallback(developerSummary, claims);
  const technicalRequired = fallback(technical, claims);
  const normalUnknownsRequired = fallback(unknowns, queued.length > 0 ? queued : claims);
  const developerUnknownsRequired = fallback(unknowns, technicalRequired);
  const normalUser = {
    audience: 'normal_user' as const,
    sections: {
      summary: renderMany(normalSummaryRequired, 'normal_user'),
      timeline: renderMany(queued, 'normal_user'),
      unknowns: renderMany(normalUnknownsRequired, 'normal_user'),
    },
  };
  const developer = {
    audience: 'developer' as const,
    sections: {
      summary: renderMany(developerSummaryRequired, 'developer'),
      graph: renderMany(graph, 'developer'),
      timeline: renderMany(queued, 'developer'),
      technical: renderMany(technicalRequired, 'developer'),
      unknowns: renderMany(developerUnknownsRequired, 'developer'),
    },
  };
  if (!Value.Check(NormalUserExplanationViewSchema, normalUser)
    || !Value.Check(DeveloperExplanationViewSchema, developer)) {
    throw new Error('Rendered explanation views failed their public contract');
  }
  return { normal_user: normalUser, developer };
}
