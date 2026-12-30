import { describe, expect, it, vi } from 'vitest';
import { AanClient, hexkitMessageUrl, hexkitProgramUrl } from '../src/client.js';
import { createHandlers } from '../src/tools.js';

const PROG = '0x' + 'a'.repeat(64);
const MSG = '0x' + 'b'.repeat(64);

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('@aan-tv/mcp tools', () => {
  it('enriches programs and messages with HexKit deep-decode URLs', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/v1/live/programs')) return jsonRes({ items: [{ id: PROG, label: 'Demo' }], next: null, total: 1 });
      if (url.includes(`/v1/live/messages/${MSG}`)) return jsonRes({ id: MSG, outcome: 'answered' });
      if (url.includes('/v1/live/messages')) return jsonRes({ items: [{ id: MSG }], next: null, total: 1 });
      if (url.includes('/v1/live/address/')) return jsonRes({ id: PROG, free: '100' });
      if (url.includes('/v1/live/status')) return jsonRes({ head: 100, stale: false });
      if (url.includes('/v1/explorer/pulse')) return jsonRes({ available: true, finalized_block: 100 });
      if (url.includes('/v1/live/codes/')) return new Response('service Demo {}', { status: 200 });
      if (url.includes('/v1/live/waiting')) return jsonRes({ items: [], unread: [], failed: [] });
      if (url.includes('/v1/explorer/grants/')) return jsonRes({ grant: { id: 'ref-108' } });
      if (url.includes('/v1/live/bridge/7')) return jsonRes({ nonce: 7, state: 'ready' });
      if (url.includes('/v1/live/vara-eth')) return new Response('not found', { status: 404 });
      if (url.includes('/v1/explorer/coverage')) return jsonRes({ vara_eth: { available: true, block: { number: 123 } } });
      throw new Error('unexpected url: ' + url);
    });

    const handlers = createHandlers(new AanClient({ fetchImpl: fetchMock }));

    const status = await handlers.aan_network_status();
    expect(status.isError).toBeUndefined();
    expect(status.content[0]?.text).toContain('"finalized_block": 100');

    const progs = await handlers.aan_search_programs({ q: 'demo', active: true });
    expect(JSON.parse(progs.content[0]!.text).items[0].hexkit_url).toBe(hexkitProgramUrl(PROG));

    const addr = await handlers.aan_inspect_address({ id: PROG });
    expect(JSON.parse(addr.content[0]!.text).links.hexkit).toBe(hexkitProgramUrl(PROG));

    const msgs = await handlers.aan_list_messages({ address: PROG });
    expect(JSON.parse(msgs.content[0]!.text).items[0].hexkit_decode_url).toBe(hexkitMessageUrl(MSG));

    const msg = await handlers.aan_get_message({ id: MSG });
    expect(JSON.parse(msg.content[0]!.text).links.hexkit).toBe(hexkitMessageUrl(MSG));

    const idl = await handlers.aan_get_program_idl({ code_id: PROG });
    expect(idl.content[0]?.text).toContain('service Demo {}');

    const idlMissing = await handlers.aan_get_program_idl({});
    expect(idlMissing.isError).toBe(true);

    const waiting = await handlers.aan_waiting_deadlines({ kind: 'mailbox' });
    expect(waiting.isError).toBeUndefined();

    const grant = await handlers.aan_treasury_and_votes({ grant_id: 'ref-108' });
    expect(grant.content[0]?.text).toContain('ref-108');

    const bridge = await handlers.aan_bridge_status({ nonce: 7 });
    expect(bridge.content[0]?.text).toContain('"state": "ready"');

    const varaEth = await handlers.aan_vara_eth_status();
    const parsed = JSON.parse(varaEth.content[0]!.text);
    expect(parsed.source).toBe('explorer-coverage-fallback');
    expect(parsed.vara_eth.block.number).toBe(123);
  });
});
