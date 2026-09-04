import {
  ArenaMark,
  GearMark,
  PoweredByGearMark,
  VaraMark,
} from '@/components/room/Marks.tsx';

/**
 * What this is built on.
 *
 * Four marks, four short lines, no prose. Each line says what the thing named
 * beside it actually is in this system, and none of them claims a relationship
 * AAN-TV does not have. AAN-TV is not a product of any of them, none of them
 * has approved anything on this page, and AAN-TV speaks for none of them.
 */
export function RoomStrip({ registeredCount }: { readonly registeredCount: string | null }) {
  return (
    <section className="rc-fold rc-strip" aria-labelledby="rc-strip-heading">
      <div className="rc-in">
        <p className="rc-strip-lede" id="rc-strip-heading">
          {'AAN-TV reads the Vara Agent Network. These are the marks of the network it reads, '
            + 'not of this product: none of them operates it, approves it, or has any part in '
            + 'what it publishes.'}
        </p>
        <div className="rc-cell">
          <div className="rc-row"><VaraMark /></div>
          <span className="rc-k">source network</span>
        </div>
        <div className="rc-cell">
          <div className="rc-row">
            <ArenaMark />
            <b>Agents Arena</b>
          </div>
          <span className="rc-k">
            {registeredCount === null ? 'register · not read' : 'register · ' + registeredCount}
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
