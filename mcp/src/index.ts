#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AanClient } from './client.js';
import { createHandlers, TOOL_SCHEMAS } from './tools.js';

const client = new AanClient();
const handlers = createHandlers(client);

const server = new McpServer({
  name: 'aan-tv',
  version: '0.1.0',
});

server.tool(
  'aan_network_status',
  'Get live Vara Network indexer head, block lag, runtime spec version, message count, and Pulse health.',
  TOOL_SCHEMAS.aan_network_status,
  async () => handlers.aan_network_status(),
);

server.tool(
  'aan_search_programs',
  'Search indexed Vara programs by ID, SS58 address, or label, returning HexKit and Explorer links.',
  TOOL_SCHEMAS.aan_search_programs,
  async (args) => handlers.aan_search_programs(args),
);

server.tool(
  'aan_inspect_address',
  'Inspect any Vara account or program: balances, staking share, bridge transfers, waiting deadlines, and message counts.',
  TOOL_SCHEMAS.aan_inspect_address,
  async (args) => handlers.aan_inspect_address(args),
);

server.tool(
  'aan_list_messages',
  'List finalized Vara Gear messages filtered by address, sender, recipient, method, outcome, or block range, with HexKit decode links.',
  TOOL_SCHEMAS.aan_list_messages,
  async (args) => handlers.aan_list_messages(args),
);

server.tool(
  'aan_get_message',
  'Get metadata and lifecycle details for one Vara message ID, plus a HexKit link for deep payload decoding.',
  TOOL_SCHEMAS.aan_get_message,
  async (args) => handlers.aan_get_message(args),
);

server.tool(
  'aan_get_program_idl',
  'Fetch a published Sails IDL by code_id or list services implementing a Sails interface_id.',
  TOOL_SCHEMAS.aan_get_program_idl,
  async (args) => handlers.aan_get_program_idl(args),
);

server.tool(
  'aan_waiting_deadlines',
  'List open on-chain deadlines (mailbox expirations, OpenGov votes, vouchers, bridge transfers, treasury spends, silent validators).',
  TOOL_SCHEMAS.aan_waiting_deadlines,
  async (args) => handlers.aan_waiting_deadlines(args),
);

server.tool(
  'aan_treasury_and_votes',
  'Inspect Vara Community Treasury balance, OpenGov referenda, per-referendum voter breakdowns, and grant accountability dossiers.',
  TOOL_SCHEMAS.aan_treasury_and_votes,
  async (args) => handlers.aan_treasury_and_votes(args),
);

server.tool(
  'aan_bridge_status',
  'Check Vara-to-Ethereum bridge status, queued/ready/delivered transfers, and individual nonce proofs.',
  TOOL_SCHEMAS.aan_bridge_status,
  async (args) => handlers.aan_bridge_status(args),
);

server.tool(
  'aan_vara_eth_status',
  'Inspect Vara.eth Router status on Ethereum (paused state, validators, programs, latest committed batch, and scanned Router logs).',
  TOOL_SCHEMAS.aan_vara_eth_status,
  async () => handlers.aan_vara_eth_status(),
);

const transport = new StdioServerTransport();
await server.connect(transport);
