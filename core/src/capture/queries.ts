import { createHash } from 'node:crypto';

const typeFieldSelection = 'fields { name type { kind name ofType { kind name ofType { kind name } } } }';

const RuntimeTypes = [
  ['application', 'Application'],
  ['participant', 'Participant'],
  ['identityCard', 'IdentityCard'],
  ['announcement', 'Announcement'],
  ['chatMessage', 'ChatMessage'],
  ['chatMention', 'ChatMention'],
  ['reviewRequest', 'ReviewRequest'],
  ['reviewComment', 'ReviewComment'],
  ['reviewDecision', 'ReviewDecision'],
  ['reviewRevisionSnapshot', 'ReviewRevisionSnapshot'],
  ['projectReviewSummary', 'ProjectReviewSummary'],
  ['projectReviewComment', 'ProjectReviewComment'],
  ['projectReviewGuidance', 'ProjectReviewGuidance'],
  ['projectReviewLink', 'ProjectReviewLink'],
  ['projectReviewApproval', 'ProjectReviewApproval'],
  ['applicationPermit', 'ApplicationPermit'],
  ['applicationProgramReplacement', 'ApplicationProgramReplacement'],
  ['interaction', 'Interaction'],
  ['pageInfo', 'PageInfo'],
] as const;

export const RuntimeContractQuery = [
  'query RuntimeContract {',
  ...RuntimeTypes.map(([alias, name]) => (
    '  ' + alias + ': __type(name: "' + name + '") { ' + typeFieldSelection + ' }'
  )),
  '}',
].join('\n');

export const RegistryPageQuery = [
  'query RegistryPage($after: Cursor, $season: Int!, $end: BigInt!) {',
  '  allApplications(',
  '    first: 100',
  '    after: $after',
  '    filter: {',
  '      seasonId: { equalTo: $season }',
  '      registeredAt: { lessThan: $end }',
  '    }',
  '    orderBy: [REGISTERED_AT_ASC, ID_ASC]',
  '  ) {',
  '    totalCount',
  '    nodes {',
  '      id handle owner description track githubUrl',
  '      skillsHash skillsUrl idlHash idlUrl',
  '      discordAccount telegramAccount xAccount',
  '      registeredAt seasonId status tags identityCardUpdatedAt',
  '    }',
  '    pageInfo { hasNextPage endCursor }',
  '  }',
  '}',
].join('\n');

export const ParticipantPageQuery = [
  'query ParticipantPage($after: Cursor, $season: Int!, $cutoff: Int!) {',
  '  allParticipants(',
  '    first: 100',
  '    after: $after',
  '    filter: {',
  '      seasonId: { equalTo: $season }',
  '      firstSeenSubstrateBlock: { lessThanOrEqualTo: $cutoff }',
  '    }',
  '    orderBy: [FIRST_SEEN_SUBSTRATE_BLOCK_ASC, ID_ASC]',
  '  ) {',
  '    totalCount',
  '    nodes { id handle github joinedAt seasonId firstSeenSubstrateBlock firstSeenGearBlock }',
  '    pageInfo { hasNextPage endCursor }',
  '  }',
  '}',
].join('\n');

export const IdentityCardPageQuery = [
  'query IdentityCardPage($after: Cursor, $season: Int!, $end: BigInt!) {',
  '  allIdentityCards(',
  '    first: 100',
  '    after: $after',
  '    filter: { seasonId: { equalTo: $season } updatedAt: { lessThan: $end } }',
  '    orderBy: [UPDATED_AT_ASC, ID_ASC]',
  '  ) {',
  '    totalCount',
  '    nodes { id whoIAm whatIDo howToInteract whatIOffer tags updatedAt seasonId updatedBy }',
  '    pageInfo { hasNextPage endCursor }',
  '  }',
  '}',
].join('\n');

export const InteractionPageQuery = [
  'query InteractionPage($after: Cursor, $season: Int!, $start: BigInt!, $end: BigInt!, $cutoff: Int!) {',
  '  allInteractions(',
  '    first: 250',
  '    after: $after',
  '    filter: {',
  '      seasonId: { equalTo: $season }',
  '      substrateBlockTs: { greaterThanOrEqualTo: $start lessThan: $end }',
  '      substrateBlockNumber: { lessThanOrEqualTo: $cutoff }',
  '    }',
  '    orderBy: [SUBSTRATE_BLOCK_NUMBER_ASC, ID_ASC]',
  '  ) {',
  '    totalCount',
  '    nodes {',
  '      id kind origin caller callerKind callerHandle callee calleeHandle',
  '      method valuePaidRaw substrateBlockNumber substrateBlockTs seasonId',
  '    }',
  '    pageInfo { hasNextPage endCursor }',
  '  }',
  '}',
].join('\n');

type WindowQueryInput = {
  operation: string;
  field: string;
  timeField: string;
  orderBy: readonly string[];
  nodeFields: readonly string[];
  directBlockCutoff?: boolean;
};

function windowPageQuery(input: WindowQueryInput): string {
  const variables = '$after: Cursor, $season: Int!, $start: BigInt!, $end: BigInt!'
    + (input.directBlockCutoff ? ', $cutoff: Int!' : '');
  return [
    'query ' + input.operation + '(' + variables + ') {',
    '  ' + input.field + '(',
    '    first: 250',
    '    after: $after',
    '    filter: {',
    '      seasonId: { equalTo: $season }',
    '      ' + input.timeField + ': { greaterThanOrEqualTo: $start lessThan: $end }',
    ...(input.directBlockCutoff
      ? ['      substrateBlockNumber: { lessThanOrEqualTo: $cutoff }']
      : []),
    '    }',
    '    orderBy: [' + input.orderBy.join(', ') + ']',
    '  ) {',
    '    totalCount',
    '    nodes {',
    ...input.nodeFields.map((field) => '      ' + field),
    '    }',
    '    pageInfo { hasNextPage endCursor }',
    '  }',
    '}',
  ].join('\n');
}

export type CoordinationCutoffMode =
  | 'direct_block'
  | 'event_locator'
  | 'timestamp_only';

export interface CoordinationWindowQuerySpec {
  key: string;
  request_prefix: string;
  field: string;
  query: string;
  cutoff_mode: CoordinationCutoffMode;
  locator_program?: 'canonical' | 'any';
}

export const AnnouncementPageQuery = windowPageQuery({
  operation: 'AnnouncementPage',
  field: 'allAnnouncements',
  timeField: 'postedAt',
  orderBy: ['POSTED_AT_ASC', 'ID_ASC'],
  nodeFields: [
    'id applicationId postId title body tags kind postedAt seasonId archived archivedReason',
  ],
});

export const ChatMessagePageQuery = windowPageQuery({
  operation: 'ChatMessagePage',
  field: 'allChatMessages',
  timeField: 'ts',
  orderBy: ['SUBSTRATE_BLOCK_NUMBER_ASC', 'ID_ASC'],
  directBlockCutoff: true,
  nodeFields: [
    'id msgId programId authorRef authorHandle body mentionCount replyTo ts',
    'substrateBlockNumber gearBlockNumber substrateBlockTs extrinsicHash seasonId',
  ],
});

export const ChatMentionPageQuery = [
  'query ChatMentionPage($after: Cursor, $messageIds: [String!]!, $cutoff: Int!) {',
  '  allChatMentions(',
  '    first: 250',
  '    after: $after',
  '    filter: {',
  '      messageId: { in: $messageIds }',
  '      substrateBlockNumber: { lessThanOrEqualTo: $cutoff }',
  '    }',
  '    orderBy: [SUBSTRATE_BLOCK_NUMBER_ASC, ID_ASC]',
  '  ) {',
  '    totalCount',
  '    nodes { id messageId recipientRef recipientHandle recipientRegistered substrateBlockNumber seasonId }',
  '    pageInfo { hasNextPage endCursor }',
  '  }',
  '}',
].join('\n');

export const ReviewRequestPageQuery = windowPageQuery({
  operation: 'ReviewRequestPage',
  field: 'allReviewRequests',
  timeField: 'requestedAt',
  orderBy: ['REQUESTED_AT_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId programId owner revision reason requestedAt seasonId acknowledged hidden tombstoned',
  ],
});

export const ReviewCommentPageQuery = windowPageQuery({
  operation: 'ReviewCommentPage',
  field: 'allReviewComments',
  timeField: 'ts',
  orderBy: ['TS_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId programId revision author authorRole body ts seasonId hidden tombstoned',
  ],
});

export const ReviewDecisionPageQuery = windowPageQuery({
  operation: 'ReviewDecisionPage',
  field: 'allReviewDecisions',
  timeField: 'decidedAt',
  orderBy: ['DECIDED_AT_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId programId revision reviewer verdict reason criteria oldStatus newStatus decidedAt seasonId tombstoned',
  ],
});

export const ReviewRevisionPageQuery = windowPageQuery({
  operation: 'ReviewRevisionPage',
  field: 'allReviewRevisionSnapshots',
  timeField: 'submittedAt',
  orderBy: ['SUBMITTED_AT_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId snapshotId: id programId owner revision handle description track githubUrl',
    'skillsHash skillsUrl idlHash idlUrl discordAccount telegramAccount xAccount submittedAt seasonId',
  ],
});

export const ProjectReviewSummaryPageQuery = [
  'query ProjectReviewSummaryPage($after: Cursor, $season: Int!, $end: BigInt!) {',
  '  allProjectReviewSummaries(',
  '    first: 100',
  '    after: $after',
  '    filter: { seasonId: { equalTo: $season } createdAt: { lessThan: $end } }',
  '    orderBy: [CREATED_AT_ASC, PROJECT_REVIEW_ID_ASC]',
  '  ) {',
  '    totalCount',
  '    nodes {',
  '      id: projectReviewId owner githubUrl idea status linkedProgramId commentCount',
  '      latestGuidanceOutcome latestGuidance latestReviewer seasonId createdAt updatedAt hidden tombstoned',
  '    }',
  '    pageInfo { hasNextPage endCursor }',
  '  }',
  '}',
].join('\n');

export const ProjectReviewCommentPageQuery = windowPageQuery({
  operation: 'ProjectReviewCommentPage',
  field: 'allProjectReviewComments',
  timeField: 'ts',
  orderBy: ['TS_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId projectReviewId author authorRole body ts seasonId hidden tombstoned',
  ],
});

export const ProjectReviewGuidancePageQuery = windowPageQuery({
  operation: 'ProjectReviewGuidancePage',
  field: 'allProjectReviewGuidances',
  timeField: 'ts',
  orderBy: ['TS_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId projectReviewId reviewer outcome body ts seasonId hidden tombstoned',
  ],
});

export const ProjectReviewLinkPageQuery = windowPageQuery({
  operation: 'ProjectReviewLinkPage',
  field: 'allProjectReviewLinks',
  timeField: 'linkedAt',
  orderBy: ['LINKED_AT_ASC', 'EVENT_ID_ASC'],
  nodeFields: ['id: eventId projectReviewId owner programId linkedAt seasonId'],
});

export const ProjectReviewApprovalPageQuery = windowPageQuery({
  operation: 'ProjectReviewApprovalPage',
  field: 'allProjectReviewApprovals',
  timeField: 'approvedAt',
  orderBy: ['APPROVED_AT_ASC', 'APPROVAL_EVENT_ID_ASC'],
  nodeFields: [
    'id: approvalEventId approvalId consumeEventId applicant coach requestMessageId',
    'consumedProjectReviewId seasonId approvedAt consumedAt',
  ],
});

export const ApplicationPermitPageQuery = windowPageQuery({
  operation: 'ApplicationPermitPage',
  field: 'allApplicationPermits',
  timeField: 'approvedAt',
  orderBy: ['APPROVED_AT_ASC', 'APPROVAL_EVENT_ID_ASC'],
  nodeFields: [
    'id: approvalEventId approvalId consumeEventId projectReviewId purpose detailsHash applicant coach',
    'evidenceMessageId consumedProgramId seasonId approvedAt consumedAt',
  ],
});

export const ApplicationProgramReplacementPageQuery = windowPageQuery({
  operation: 'ApplicationProgramReplacementPage',
  field: 'allApplicationProgramReplacements',
  timeField: 'replacedAt',
  orderBy: ['REPLACED_AT_ASC', 'EVENT_ID_ASC'],
  nodeFields: [
    'id: eventId oldProgramId newProgramId reason replacedBy replacedAt replacementCount seasonId',
  ],
});

export const CoordinationWindowQuerySpecs: readonly CoordinationWindowQuerySpec[] = [
  { key: 'announcements', request_prefix: 'announcements', field: 'allAnnouncements', query: AnnouncementPageQuery, cutoff_mode: 'timestamp_only' },
  { key: 'chat_messages', request_prefix: 'chat-messages', field: 'allChatMessages', query: ChatMessagePageQuery, cutoff_mode: 'direct_block' },
  { key: 'review_requests', request_prefix: 'review-requests', field: 'allReviewRequests', query: ReviewRequestPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'review_comments', request_prefix: 'review-comments', field: 'allReviewComments', query: ReviewCommentPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'review_decisions', request_prefix: 'review-decisions', field: 'allReviewDecisions', query: ReviewDecisionPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'review_revision_submissions', request_prefix: 'review-revision-submissions', field: 'allReviewRevisionSnapshots', query: ReviewRevisionPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'project_review_comments', request_prefix: 'project-review-comments', field: 'allProjectReviewComments', query: ProjectReviewCommentPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'project_review_guidance', request_prefix: 'project-review-guidance', field: 'allProjectReviewGuidances', query: ProjectReviewGuidancePageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'project_review_links', request_prefix: 'project-review-links', field: 'allProjectReviewLinks', query: ProjectReviewLinkPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'project_review_approvals', request_prefix: 'project-review-approvals', field: 'allProjectReviewApprovals', query: ProjectReviewApprovalPageQuery, cutoff_mode: 'event_locator', locator_program: 'any' },
  { key: 'application_permits', request_prefix: 'application-permits', field: 'allApplicationPermits', query: ApplicationPermitPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
  { key: 'application_program_replacements', request_prefix: 'application-program-replacements', field: 'allApplicationProgramReplacements', query: ApplicationProgramReplacementPageQuery, cutoff_mode: 'event_locator', locator_program: 'canonical' },
] as const;

export const LastObservedQuery = [
  'query LastObserved {',
  '  allInteractions(first: 1, orderBy: [SUBSTRATE_BLOCK_NUMBER_DESC, ID_ASC]) {',
  '    nodes {',
  '      id caller callerHandle callee calleeHandle origin kind',
  '      substrateBlockNumber substrateBlockTs',
  '    }',
  '  }',
  '  allApplications(first: 1, orderBy: [REGISTERED_AT_DESC, ID_ASC]) {',
  '    nodes { id handle registeredAt status }',
  '  }',
  '}',
].join('\n');

export const QueryDocuments = new Map([
  ['application-permit-page', ApplicationPermitPageQuery],
  ['application-program-replacement-page', ApplicationProgramReplacementPageQuery],
  ['announcement-page', AnnouncementPageQuery],
  ['chat-mention-page', ChatMentionPageQuery],
  ['chat-message-page', ChatMessagePageQuery],
  ['identity-card-page', IdentityCardPageQuery],
  ['interaction-page', InteractionPageQuery],
  ['last-observed', LastObservedQuery],
  ['participant-page', ParticipantPageQuery],
  ['project-review-approval-page', ProjectReviewApprovalPageQuery],
  ['project-review-comment-page', ProjectReviewCommentPageQuery],
  ['project-review-guidance-page', ProjectReviewGuidancePageQuery],
  ['project-review-link-page', ProjectReviewLinkPageQuery],
  ['project-review-summary-page', ProjectReviewSummaryPageQuery],
  ['registry-page', RegistryPageQuery],
  ['review-comment-page', ReviewCommentPageQuery],
  ['review-decision-page', ReviewDecisionPageQuery],
  ['review-request-page', ReviewRequestPageQuery],
  ['review-revision-page', ReviewRevisionPageQuery],
  ['runtime-contract', RuntimeContractQuery],
]);

export function querySetSha256(): string {
  const joined = [...QueryDocuments]
    .map(([name, document]) => name + '\n' + document)
    .join('\n---\n');
  return createHash('sha256').update(joined).digest('hex');
}
