export const expressionSignalKeys = [
  'registry_profile_update_events',
  'identity_card_expression_events',
  'chat_messages',
  'board_announcements',
  'review_expression_events',
  'distinct_expressing_applications',
] as const;

export type ExpressionSignalKey = typeof expressionSignalKeys[number];

export interface UnavailableExpressionValue {
  state: 'unavailable';
  value: null;
  reason_code: 'expression_source_not_in_capture_contract';
}

export type ExpressionSummary = Record<ExpressionSignalKey, UnavailableExpressionValue>;

function unavailableExpressionValue(): UnavailableExpressionValue {
  return {
    state: 'unavailable',
    value: null,
    reason_code: 'expression_source_not_in_capture_contract',
  };
}

/**
 * T03 captured no expression event stream. Registry row state, including
 * identity-card update timestamps, is therefore not converted into an event
 * count. Every supported expression key stays structurally unavailable.
 */
export function summarizeExpression(): ExpressionSummary {
  return {
    registry_profile_update_events: unavailableExpressionValue(),
    identity_card_expression_events: unavailableExpressionValue(),
    chat_messages: unavailableExpressionValue(),
    board_announcements: unavailableExpressionValue(),
    review_expression_events: unavailableExpressionValue(),
    distinct_expressing_applications: unavailableExpressionValue(),
  };
}
