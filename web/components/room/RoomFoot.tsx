import { PoweredByGearMark, VaraMark } from '@/components/room/Marks.tsx';
import { SiteNav, type NavEntry } from '@/components/shell/SiteNav.tsx';
import { Wordmark } from '@/components/brand/Wordmark.tsx';

/**
 * The foot.
 *
 * The prototype puts the marks, the surfaces and the standing credits here, and
 * so does this. The complete list of surfaces this deployment serves is the
 * site navigation, unchanged from every other page: the landing page opens with
 * a picture rather than with a directory, so the directory is where a reader
 * arrives after it.
 */
export function RoomFoot({ entries }: { readonly entries: readonly NavEntry[] }) {
  return (
    <footer className="rc-foot">
      <div className="rc-in">
        <div className="rc-logos">
          <Wordmark className="rc-wm" />
          <span className="rc-x">on</span>
          <VaraMark />
          <span className="rc-x">·</span>
          <PoweredByGearMark clipId="rc-pbg-foot" />
        </div>
        <SiteNav entries={entries} />
        <div className="rc-k">
          {'Photograph: “Goddard TV Control Room”, NASA Goddard, CC BY 2.0 · decoration, '
            + 'nothing is read from it'}
          <br />
          {'AAN-TV is independently operated and is not an official Vara product.'}
        </div>
      </div>
    </footer>
  );
}
