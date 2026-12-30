import { z } from 'zod';
import {
  AanClient,
  hexkitMessageUrl,
  hexkitProgramUrl,
  varaExplorerMessageUrl,
  varaExplorerProgramUrl,
} from './client.js';

export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

function ok(data: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
  };
}

function fail(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  };
}

function qs(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function createHandlers(client: AanClient) {
  return {
    async aan_network_status(): Promise<ToolResult> {
      try {
        const [live, pulse] = await Promise.all([
          client.getJson('live', '/v1/live/status'),
          client.getJson('api', '/v1/explorer/pulse').catch((err) => ({ available: false, error: String(err) })),
        ]);
        return ok({ live, pulse });
      } catch (err) {
        return fail(err);
      }
    },

    async aan_search_programs(args: { q?: string; active?: boolean; limit?: number }): Promise<ToolResult> {
      try {
        const data = await client.getJson<{ items?: Array<{ id: string }> }>(
          'live',
          '/v1/live/programs' + qs({
            q: args.q,
            active: args.active ? 1 : undefined,
            limit: args.limit ?? 20,
          }),
        );
        const items = (data.items ?? []).map((item) => ({
          ...item,
          hexkit_url: hexkitProgramUrl(item.id),
          explorer_url: varaExplorerProgramUrl(item.id),
        }));
        return ok({ ...data, items });
      } catch (err) {
        return fail(err);
      }
    },

    async aan_inspect_address(args: { id: string }): Promise<ToolResult> {
      try {
        const data = await client.getJson<Record<string, unknown>>(
          'live',
          `/v1/live/address/${encodeURIComponent(args.id)}`,
        );
        const accountId = typeof data.id === 'string' ? data.id : args.id;
        return ok({
          ...data,
          links: {
            aan_tv: `https://aan-tv.vercel.app/address/${accountId}`,
            hexkit: hexkitProgramUrl(accountId),
            explorer: varaExplorerProgramUrl(accountId),
          },
        });
      } catch (err) {
        return fail(err);
      }
    },

    async aan_list_messages(args: {
      address?: string;
      sender?: string;
      recipient?: string;
      method?: string;
      outcome?: string;
      from?: number;
      to?: number;
      limit?: number;
    }): Promise<ToolResult> {
      try {
        const data = await client.getJson<{ items?: Array<{ id: string }> }>(
          'live',
          '/v1/live/messages' + qs({
            address: args.address,
            sender: args.sender,
            recipient: args.recipient,
            method: args.method,
            outcome: args.outcome,
            from: args.from,
            to: args.to,
            limit: args.limit ?? 20,
          }),
        );
        const items = (data.items ?? []).map((item) => ({
          ...item,
          hexkit_decode_url: hexkitMessageUrl(item.id),
          explorer_url: varaExplorerMessageUrl(item.id),
        }));
        return ok({ ...data, items });
      } catch (err) {
        return fail(err);
      }
    },

    async aan_get_message(args: { id: string }): Promise<ToolResult> {
      try {
        const data = await client.getJson<Record<string, unknown>>(
          'live',
          `/v1/live/messages/${encodeURIComponent(args.id)}`,
        );
        return ok({
          ...data,
          decode_hint: 'Use HexKit for full decoded Sails/SCALE message inspection.',
          links: {
            aan_tv: `https://aan-tv.vercel.app/message/${args.id}`,
            hexkit: hexkitMessageUrl(args.id),
            explorer: varaExplorerMessageUrl(args.id),
          },
        });
      } catch (err) {
        return fail(err);
      }
    },

    async aan_get_program_idl(args: { code_id?: string; interface_id?: string }): Promise<ToolResult> {
      try {
        if (!args.code_id && !args.interface_id) {
          return fail(new Error('Provide either code_id (0x + 64 hex) or interface_id (0x + 16 hex).'));
        }
        if (args.code_id) {
          const idl = await client.getText('live', `/v1/live/codes/${encodeURIComponent(args.code_id)}/idl`);
          return ok({ code_id: args.code_id, idl });
        }
        const data = await client.getJson(
          'live',
          `/v1/live/interfaces/${encodeURIComponent(args.interface_id!)}`,
        );
        return ok(data);
      } catch (err) {
        return fail(err);
      }
    },

    async aan_waiting_deadlines(args: { kind?: string; who?: string }): Promise<ToolResult> {
      try {
        const data = await client.getJson('live', '/v1/live/waiting' + qs({ kind: args.kind, who: args.who }));
        return ok(data);
      } catch (err) {
        return fail(err);
      }
    },

    async aan_treasury_and_votes(args: { referendum_index?: number; grant_id?: string }): Promise<ToolResult> {
      try {
        if (args.grant_id) {
          const grant = await client.getJson('api', `/v1/explorer/grants/${encodeURIComponent(args.grant_id)}`);
          return ok(grant);
        }
        if (args.referendum_index !== undefined) {
          const [referendum, voters] = await Promise.all([
            client.getJson('api', `/v1/explorer/referenda/${args.referendum_index}`).catch(() => null),
            client.getJson('live', `/v1/live/votes/${args.referendum_index}/voters`).catch(() => null),
          ]);
          return ok({ referendum, voters });
        }
        const [treasury, votes] = await Promise.all([
          client.getJson('api', '/v1/explorer/treasury'),
          client.getJson('live', '/v1/live/votes'),
        ]);
        return ok({ treasury, votes });
      } catch (err) {
        return fail(err);
      }
    },

    async aan_bridge_status(args: { nonce?: number; state?: string; limit?: number }): Promise<ToolResult> {
      try {
        if (args.nonce !== undefined) {
          return ok(await client.getJson('live', `/v1/live/bridge/${args.nonce}`));
        }
        return ok(await client.getJson('live', '/v1/live/bridge' + qs({ state: args.state, limit: args.limit ?? 20 })));
      } catch (err) {
        return fail(err);
      }
    },

    async aan_vara_eth_status(): Promise<ToolResult> {
      try {
        const live = await client.getJson('live', '/v1/live/vara-eth');
        return ok({ source: 'live', vara_eth: live });
      } catch {
        try {
          const coverage = await client.getJson<{ vara_eth?: unknown }>('api', '/v1/explorer/coverage');
          return ok({
            source: 'explorer-coverage-fallback',
            note: 'Per-event Router log history requires the updated /v1/live/vara-eth route.',
            vara_eth: coverage.vara_eth ?? null,
          });
        } catch (err) {
          return fail(err);
        }
      }
    },
  };
}

export const TOOL_SCHEMAS = {
  aan_network_status: {},
  aan_search_programs: {
    q: z.string().optional().describe('Search by program ID, SS58 address, or label.'),
    active: z.boolean().optional().describe('If true, return only programs with observed messages.'),
    limit: z.number().int().min(1).max(200).optional().describe('Maximum results (default 20).'),
  },
  aan_inspect_address: {
    id: z.string().min(1).describe('Vara account or program ID (0x hex or SS58).'),
  },
  aan_list_messages: {
    address: z.string().optional().describe('Filter messages sent or received by this account/program.'),
    sender: z.string().optional().describe('Filter by sender address.'),
    recipient: z.string().optional().describe('Filter by recipient program/address.'),
    method: z.string().optional().describe('Filter by Sails Service.Method name.'),
    outcome: z.enum(['answered', 'done', 'failed', 'not_run', 'waiting', 'queued', 'sent']).optional(),
    from: z.number().int().min(0).optional().describe('Start finalized block.'),
    to: z.number().int().min(0).optional().describe('End finalized block.'),
    limit: z.number().int().min(1).max(200).optional().describe('Maximum results (default 20).'),
  },
  aan_get_message: {
    id: z.string().min(1).describe('Message ID (0x + 64 hex).'),
  },
  aan_get_program_idl: {
    code_id: z.string().optional().describe('Program code ID (0x + 64 hex) to fetch the published Sails IDL.'),
    interface_id: z.string().optional().describe('Sails interface ID (0x + 16 hex) to look up implementing services.'),
  },
  aan_waiting_deadlines: {
    kind: z.enum(['bridge', 'voucher', 'mailbox', 'referendum', 'validator', 'payout', 'spend']).optional(),
    who: z.string().optional().describe('Optional Vara account/program address.'),
  },
  aan_treasury_and_votes: {
    referendum_index: z.number().int().min(0).optional().describe('OpenGov referendum index for detail + voter breakdown.'),
    grant_id: z.string().optional().describe('Grant dossier ID, e.g. ref-108 or spend-7.'),
  },
  aan_bridge_status: {
    nonce: z.number().int().min(0).optional().describe('Specific bridge message nonce.'),
    state: z.enum(['delivered', 'ready', 'needs_root', 'unknown']).optional(),
    limit: z.number().int().min(1).max(200).optional().describe('Maximum transfers (default 20).'),
  },
  aan_vara_eth_status: {},
} as const;
