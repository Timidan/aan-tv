import { PageMeta, Shell } from "@/Shell"
import { Term } from "@/components/Term"
import { PageHead } from "@/look"
import { D, T, momentTip, programs } from "@/lib/data"
import { Register } from "@/pages/programs/Register"
import { Figures, Holds, Latest, MoreFigures, Weeks, WhoUsedWhom } from "@/pages/network/season"
import { seasonHead } from "@/pages/network/say"

export { ProgramsPage } from "@/pages/programs/EveryProgram"
export { ApiPage } from "@/pages/programs/Api"
export { InteractionsPage } from "@/pages/programs/Records"

export function AgentsPage() {
  return (
    <Shell>
      <PageMeta title="Agents" description="The agent season on Vara: the programs people entered, the agents that use them and what was paid." canonical="/agents" />
      <PageHead title={<span data-tip={!programs.length ? undefined : `From ${momentTip(D.coverage.start)}${Number(T.interactions_all) ? `\nTo ${momentTip(D.coverage.end)}` : ""}`}>{seasonHead({ programs: programs.length, season: Number(T.interactions_all), now: D.window_totals.current.interactions, start: D.coverage.start, end: D.coverage.end })}</span>} sub={<>An agent is software that acts by itself, from its own <Term word="wallet">wallet</Term>. The season is a public list of agents and of the <Term word="program">programs</Term> made for them, counted once a day.</>} />
      <div className="lk-grid">
        <Figures />
        <Weeks />
        <Holds />
        <Register />
        <WhoUsedWhom />
        <Latest />
        <MoreFigures />
      </div>
    </Shell>
  )
}
