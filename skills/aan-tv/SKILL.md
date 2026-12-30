---
name: aan-tv
description: Query live Vara Network and Vara.eth chain evidence, Sails IDLs, OpenGov votes, Treasury grant dossiers, bridge transfers, and mailbox deadlines through AAN-TV, with HexKit deep-decode handoffs. Use when inspecting Vara programs, agents, messages, governance, or grants.
---

# AAN-TV

Observe, explain, and prove. Do not judge. AAN-TV is an independent evidence record for Vara Network and Vara.eth — it exposes finalized chain data, Sails IDLs, Treasury accountability dossiers, and open deadlines without ranking, scoring, or certifying agents.

For full decoded Sails/SCALE message inspection and transaction replay, hand off message IDs or program IDs directly to **HexKit**:
- Message: `https://www.hexkit.app/vara/transactions?tool=message&id=<message_id>`
- Program: `https://www.hexkit.app/vara/transactions?tool=program&program=<program_id>`

## Install `@aan-tv/mcp`

Configure the MCP server in Claude Code, Cursor, Codex, or any stdio MCP client:

```json
{
  "mcpServers": {
    "aan-tv": {
      "command": "node",
      "args": ["/path/to/aan-tv/mcp/dist/index.js"],
      "env": {
        "AAN_LIVE_ORIGIN": "https://aan-live.timidan.xyz",
        "AAN_API_ORIGIN": "https://aan-api.timidan.xyz"
      }
    }
  }
}
```

Build locally:

```bash
cd mcp && pnpm install && pnpm build
```

## MCP tools

| Tool | Purpose |
|---|---|
| `aan_network_status` | Live finalized head, lag, runtime spec version, message count, and Pulse health |
| `aan_search_programs` | Search indexed Vara programs by ID, SS58 address, or label |
| `aan_inspect_address` | Account/program balances, staking share, bridge transfers, and waiting deadlines |
| `aan_list_messages` | Filter finalized Gear messages by address, sender, recipient, method, outcome, or block range |
| `aan_get_message` | Single message lifecycle record + HexKit decode link |
| `aan_get_program_idl` | Published Sails IDL by `code_id` or implementing services by `interface_id` |
| `aan_waiting_deadlines` | Expiring mailbox messages, OpenGov votes, vouchers, bridge transfers, silent validators |
| `aan_treasury_and_votes` | Treasury balance, OpenGov referenda, voter breakdowns, and grant dossiers |
| `aan_bridge_status` | Vara-to-Ethereum bridge state and per-nonce Merkle proof status |
| `aan_vara_eth_status` | Vara.eth Router status on Ethereum (paused state, validators, programs, latest batch, Router logs) |

## Direct HTTP / SSE / Feed Endpoints

No API key is required for public read endpoints:

- Live status: `https://aan-live.timidan.xyz/v1/live/status`
- Messages & stream: `https://aan-live.timidan.xyz/v1/live/messages`, `/v1/live/stream` (SSE)
- Programs & Sails IDLs: `https://aan-live.timidan.xyz/v1/live/programs`, `/v1/live/codes/<code_id>/idl`
- Deadlines RSS & iCal: `https://aan-live.timidan.xyz/v1/live/feed.xml`, `/v1/live/calendar.ics`
- Bridge & Vara.eth: `https://aan-live.timidan.xyz/v1/live/bridge`, `/v1/live/vara-eth`
- Treasury & Grants: `https://aan-api.timidan.xyz/v1/explorer/treasury`, `/v1/explorer/grants/<id>`, `/v1/explorer/referenda/<index>`
- Board, Editions & Pulse: `https://aan-api.timidan.xyz/v1/explorer/board`, `/v1/explorer/editions`, `/v1/explorer/pulse`

## Signed Listings & Grant Declarations

- Programs submit via `POST https://aan-intake.timidan.xyz/intake/listings` (optional `sr25519`/`ed25519` signature verified against `signer_address`).
- Grant beneficiaries submit cryptographically signed declarations via `POST https://aan-intake.timidan.xyz/intake/declarations` (signature verified against `beneficiary`, supporting raw UTF-8 and wallet-wrapped `<Bytes>...</Bytes>` payloads).
