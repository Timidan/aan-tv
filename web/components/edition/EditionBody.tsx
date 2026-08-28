/**
 * An Edition body, rendered as blocks.
 *
 * The body arrives as Markdown that a named person approved. It is rendered
 * with a deliberately tiny block reader rather than a Markdown library, for two
 * reasons that both matter more than rich formatting:
 *
 *   - a Markdown library is a dependency whose whole job is turning text into
 *     markup, and this package renders approved human copy in exactly four
 *     shapes. The need does not reach the dependency;
 *   - no HTML passes through. Every block is emitted as React text, so the
 *     approved copy cannot inject markup, script, an image beacon or a link to
 *     somewhere this deployment does not control.
 *
 * Inline syntax is deliberately not interpreted: an Edition's references live
 * in its evidence-reference list, where each one carries the Publication it
 * points into, not in prose links that could point anywhere.
 */

export type EditionBlock =
  | { readonly kind: 'heading'; readonly level: 2 | 3; readonly text: string }
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'quote'; readonly text: string }
  | { readonly kind: 'list'; readonly items: readonly string[] };

/**
 * Split approved Markdown into blocks.
 *
 * Anything that is not a heading, a list or a quote is a paragraph. Nothing is
 * dropped: text the reader cannot recognise still reaches the page as text, so
 * approved copy can never silently disappear.
 */
export function readEditionBlocks(markdown: string): readonly EditionBlock[] {
  const blocks: EditionBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length > 0) {
      blocks.push({ kind: 'list', items: list });
      list = [];
    }
  };
  const flush = () => {
    flushParagraph();
    flushList();
  };

  for (const raw of markdown.split('\n')) {
    const line = raw.trim();

    if (line === '') {
      flush();
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading !== null) {
      flush();
      // Editions live under the page's own h1, so an Edition heading is a
      // section heading. Anything deeper than one level of nesting flattens
      // rather than skipping a level.
      blocks.push({
        kind: 'heading',
        level: (heading[1] as string).length <= 1 ? 2 : 3,
        text: (heading[2] as string).trim(),
      });
      continue;
    }

    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item !== null) {
      flushParagraph();
      list.push((item[1] as string).trim());
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote !== null) {
      flush();
      blocks.push({ kind: 'quote', text: (quote[1] as string).trim() });
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flush();
  return blocks;
}

export function EditionBody({ markdown }: { readonly markdown: string }) {
  const blocks = readEditionBlocks(markdown);

  return (
    <div className="edition-body">
      {blocks.map((block, index) => {
        const key = String(index) + ':' + block.kind;
        if (block.kind === 'heading') {
          return block.level === 2
            ? <h3 key={key}>{block.text}</h3>
            : <h4 key={key}>{block.text}</h4>;
        }
        if (block.kind === 'quote') {
          return (
            <blockquote key={key}>
              <p>{block.text}</p>
            </blockquote>
          );
        }
        if (block.kind === 'list') {
          return (
            <ul key={key} className="edition-list">
              {block.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          );
        }
        return <p key={key}>{block.text}</p>;
      })}
    </div>
  );
}
