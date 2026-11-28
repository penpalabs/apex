// A link to a section (or, for 'overview', the home page). It is a real <a href>, so the browser's own link
// behaviour works: open in a new tab, copy the address, and crawlers see it. A plain left click navigates inside
// the app instead of reloading; any modified or non-left click is left to the browser.
import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { pathOf } from './sections';

const BASE = import.meta.env.BASE_URL; // '/' or '/apex/' (see vite.config.ts)

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'> & { id: string; onGo: (id: string) => void };

export function SectionLink({ id, onGo, ...rest }: Props) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onGo(id);
  };
  return <a {...rest} href={pathOf(id, BASE)} onClick={onClick} />;
}
