import {
  ArenaMark,
  GearMark,
  PoweredByGearMark,
  VaraMark,
} from './Marks';

/**
 * What this is built on: four marks, each with the one word that says what it is here. No prose.
 */
export function RoomStrip({ registeredCount }: { readonly registeredCount: string | null }) {
  return (
    <section className="rc-fold rc-strip" aria-label="The network AAN-TV reads">
      <div className="rc-in">
        <div className="rc-cell">
          <div className="rc-row"><VaraMark /></div>
          <span className="rc-k">the network it reads</span>
        </div>
        <div className="rc-cell">
          <div className="rc-row">
            <ArenaMark />
            <b>Agents Arena</b>
          </div>
          <span className="rc-k">
            {registeredCount === null ? 'the register · not read' : 'the register · ' + registeredCount + ' programs'}
          </span>
        </div>
        <div className="rc-cell">
          <div className="rc-row"><PoweredByGearMark clipId="rc-pbg-strip" /></div>
          <span className="rc-k">runtime</span>
        </div>
        <div className="rc-cell">
          <div className="rc-row">
            <GearMark />
          </div>
          <span className="rc-k">protocol</span>
        </div>
      </div>
    </section>
  );
}
