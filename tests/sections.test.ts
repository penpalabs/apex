import { describe, it, expect } from 'vitest';
import { SECTION_META, GROUPS, groupOf, metaById, neighbours, pathOf, sectionFromPath } from '../src/web/sections';

describe('sidebar taxonomy', () => {
  it('every section belongs to exactly one group', () => {
    for (const m of SECTION_META) {
      const groups = GROUPS.filter((g) => g.ids.includes(m.id));
      expect(groups, `section ${m.id}`).toHaveLength(1);
    }
  });

  it('every grouped id is a real section (no typos / stale ids)', () => {
    for (const g of GROUPS) {
      for (const id of g.ids) expect(metaById[id], `group ${g.label} id ${id}`).toBeDefined();
    }
  });

  it('the groups cover all sections with no extras', () => {
    const grouped = GROUPS.flatMap((g) => g.ids).sort();
    const all = SECTION_META.map((m) => m.id).sort();
    expect(grouped).toEqual(all);
  });

  it('groupOf returns the right category', () => {
    expect(groupOf('network')).toBe('Network basics');
    expect(groupOf('raft')).toBe('Distributed systems');
    expect(groupOf('crypto')).toBe('Cryptography');
    expect(groupOf('certs')).toBe('Security & web');
    expect(groupOf('nonexistent')).toBeNull();
  });
});

describe('section URLs', () => {
  it('maps paths under either deploy base to the section, tolerating a missing trailing slash', () => {
    expect(sectionFromPath('/raft/', '/')).toBe('raft');
    expect(sectionFromPath('/apex/raft/', '/apex/')).toBe('raft');
    expect(sectionFromPath('/apex/raft', '/apex/')).toBe('raft');
    expect(pathOf('raft', '/apex/')).toBe('/apex/raft/');
  });
  it('sends the base path, unknown ids, and paths outside the base to the overview', () => {
    for (const [p, base] of [['/', '/'], ['/apex/', '/apex/'], ['/nope/', '/'], ['/raft/', '/apex/'], ['/raft/x/', '/']]) {
      expect(sectionFromPath(p, base), p).toBe('overview');
    }
    expect(pathOf('overview', '/apex/')).toBe('/apex/');
  });
  it('every section round-trips through its URL', () => {
    for (const { id } of SECTION_META) expect(sectionFromPath(pathOf(id, '/apex/'), '/apex/')).toBe(id);
  });
});

describe('neighbours — previous / next within an area', () => {
  it('walking next from the first section visits the whole area in order, and prev walks it back', () => {
    for (const g of GROUPS) {
      const fwd: string[] = [];
      for (let id: string | null = g.ids[0]; id; id = neighbours(id)!.next) fwd.push(id);
      expect(fwd).toEqual(g.ids);
      const back: string[] = [];
      for (let id: string | null = g.ids[g.ids.length - 1]; id; id = neighbours(id)!.prev) back.push(id);
      expect(back).toEqual([...g.ids].reverse());
    }
  });
  it('names the area, has no prev at the start or next at the end, and is null for unknown ids', () => {
    for (const g of GROUPS) {
      expect(neighbours(g.ids[0])).toMatchObject({ group: g.label, prev: null });
      expect(neighbours(g.ids[g.ids.length - 1])!.next).toBeNull();
    }
    expect(neighbours('no-such-section')).toBeNull();
  });
});
