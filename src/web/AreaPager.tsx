// Previous / next section within the open section's area, at the bottom of the page, so a reader can keep going
// through an area without reopening its menu.
import { metaById, neighbours } from './sections';
import { SectionLink } from './SectionLink';

export function AreaPager({ id, onGo }: { id: string; onGo: (id: string) => void }) {
  const n = neighbours(id);
  if (!n || (!n.prev && !n.next)) return null;
  return (
    <nav className="pager" aria-label={`More in ${n.group}`}>
      {n.prev && (
        <SectionLink id={n.prev} onGo={onGo} className="pager-link prev" rel="prev">
          <span className="pager-dir">← Previous in {n.group}</span>
          <span className="pager-label">{metaById[n.prev].label}</span>
        </SectionLink>
      )}
      {n.next && (
        <SectionLink id={n.next} onGo={onGo} className="pager-link next" rel="next">
          <span className="pager-dir">Next in {n.group} →</span>
          <span className="pager-label">{metaById[n.next].label}</span>
        </SectionLink>
      )}
    </nav>
  );
}
