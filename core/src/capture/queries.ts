import { createHash } from 'node:crypto';

export const RuntimeContractQuery = [
  'query RuntimeContract {',
  '  application: __type(name: "Application") {',
  '    fields { name type { kind name ofType { kind name ofType { kind name } } } }',
  '  }',
  '  interaction: __type(name: "Interaction") {',
  '    fields { name type { kind name ofType { kind name ofType { kind name } } } }',
  '  }',
  '  pageInfo: __type(name: "PageInfo") {',
  '    fields { name type { kind name ofType { kind name ofType { kind name } } } }',
  '  }',
  '}',
].join('\n');

export const RegistryPageQuery = [
  'query RegistryPage($after: Cursor, $season: Int!) {',
  '  allApplications(',
  '    first: 100',
  '    after: $after',
  '    filter: { seasonId: { equalTo: $season } }',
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
  ['interaction-page', InteractionPageQuery],
  ['last-observed', LastObservedQuery],
  ['registry-page', RegistryPageQuery],
  ['runtime-contract', RuntimeContractQuery],
]);

export function querySetSha256(): string {
  const joined = [...QueryDocuments]
    .map(([name, document]) => name + '\n' + document)
    .join('\n---\n');
  return createHash('sha256').update(joined).digest('hex');
}
