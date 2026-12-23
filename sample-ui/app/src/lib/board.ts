import { Bank, Cube, Newspaper, Robot, Rows } from "@phosphor-icons/react"
import { useEffect, useMemo, useState } from "react"
import { CAPTURE_ID, fetchJson, useExplorer } from "./api"
import { D, programs } from "./data"
import { fallbackTreasury, type TreasuryPayload } from "./treasury"

export const NAV = [["/board", "Board", Rows], ["/editions", "Editions", Newspaper], ["/treasury", "Treasury", Bank], ["/chain", "Chain", Cube], ["/agents", "Agents", Robot]] as const
export const categories = ["defi", "game", "infra", "agent", "grant", "other"] as const
export const lanes = { all: "All", ecosystem: "Apps & Programs", agents: "Agent Network", vara_eth: "Vara.eth", treasury: "Treasury" }
export type Lane = keyof typeof lanes
export type BoardProgram = {
  id: string; name: string; category: string; messages_14d: number | null; previous_14d: number | null
  distinct_senders: number | null; daily: number[] | null; quiet_days: number | null; status: string; storage: string
  referendum_index?: number | null; source?: string; repo?: string | null; url?: string | null
}
type WireItem = { at: string; title: string; href: string; lane: Exclude<Lane, "all">; block: number | null }
export type Board = {
  dates: string[]; captured_at: string; edition_number: number | null; finalized_block: number | null
  agents: BoardProgram[]; ecosystem: BoardProgram[]; wire: WireItem[]; limitations: string[]
  treasury: Pick<TreasuryPayload, "free_raw" | "referenda" | "spends" | "deciding_asks_raw"> & { deciding_asks_count: number | null; funded_spends: TreasuryPayload["spends"] | null }
  vara_eth: {
    paused: boolean | null; last_batch_ms: number | null; programs: number | null; validators: number | null
    days_since_last_batch: number | null; message_nonce: string | null; queue_length: number | null
    delta?: { programs: number | null; validators: number | null } | null
  }
}
type Pulse = {
  available: boolean; stale: boolean; checked_at: string; finalized_block: number; spec_version: number
  referendum_count: number | null; ongoing_count: number | null; treasury_free_raw: string | null
}

function fallbackBoard(): Board {
  const end = Date.parse(D.capture.boundary), t = fallbackTreasury()
  const eth = D.vara_eth?.available ? D.vara_eth : null
  const watch = (D as typeof D & { watchlist?: (Pick<BoardProgram,"id" | "name" | "category" | "source" | "referendum_index"> & {
    added_at?: string; onchain?: { program_read: string; program: string | null }
  })[] }).watchlist
  const dates = Array.from({ length: 14 }, (_, i) => new Date(end - 1 - (13-i)*86400000).toISOString().slice(0,10))
  return {
    dates, captured_at: D.capture.boundary, finalized_block: D.sources.chain.finalized_block, edition_number: null,
    ecosystem: (watch ?? []).filter(p => !D.programs[p.id] && (!p.added_at || Date.parse(p.added_at) <= end)).map(p => ({
      ...p, messages_14d: null, previous_14d: null, distinct_senders: null, daily: null, quiet_days: null, status: "unavailable",
      storage: p.onchain?.program_read === "absent" ? "absent" : p.onchain?.program_read === "ok" ? p.onchain.program ?? "unknown" : "unavailable",
    })),
    wire: [], limitations: ["Board feed unavailable. Showing the capture summary. Wire, payouts and wake-up history are unavailable."],
    agents: programs.map(p => ({
      id: p.id, name: p.handle, category: "agent", messages_14d: p.interactions_in.current, previous_14d: p.interactions_in.previous,
      distinct_senders: p.unique_callers_current, daily: p.daily ? dates.map(d => p.daily[d] ?? 0) : null,
      quiet_days: p.last_interaction ? Math.floor((end - p.last_interaction.ts) / 86400000) : null,
      status: p.interactions_in.current == null ? "unavailable" : p.interactions_in.current ? "active" : "quiet",
      storage: p.onchain.program_read === "absent" ? "absent" : p.onchain.program_read === "ok" ? p.onchain.program ?? "unknown" : "unavailable",
    })),
    treasury: { ...t, free_raw: t.account_read === "ok" ? t.free_raw : null, deciding_asks_count: null, funded_spends: null },
    vara_eth: {
      programs: eth?.programs ?? null, validators: eth?.validators ?? null, paused: eth?.paused ?? null,
      last_batch_ms: eth?.last_batch_ms ?? null, days_since_last_batch: eth?.days_since_last_batch ?? null,
      queue_length: D.chain?.bridge?.queue_length ?? null, message_nonce: D.chain?.bridge?.message_nonce ?? null,
    },
  }
}

export function useBoard() {
  const { data, loading } = useExplorer<Board & { capture_id: string }>("/board")
  const fallback = useMemo(() => fallbackBoard(), [])
  const board = data?.capture_id === CAPTURE_ID && data.dates && data.agents && data.treasury ? data : null
  return { board: board ?? fallback, fallback: !board && !loading, loading }
}

// The pulse follows the head independently of the reader's selected capture.
export function usePulse() {
  const [pulse, setPulse] = useState<Pulse | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const read = async () => {
      const next = await fetchJson<Pulse>("/v1/explorer/pulse", AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])).catch(() => null)
      if (!controller.signal.aborted) setPulse(next?.available ? next : null)
    }
    void read()
    const timer = setInterval(read, 60000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [])
  return pulse
}
