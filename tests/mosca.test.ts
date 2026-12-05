import { describe, it, expect } from 'vitest';
import { assess, PROTECTIONS } from '../src/web/mosca';

// Invariant-tested: Mosca's inequality has no external numbers to check against, so these are hand-worked cases and
// properties of the comparison.
describe("Mosca's inequality", () => {
  it('hand-worked cases', () => {
    expect(assess({ x: 10, y: 5, z: 12 })).toEqual({ atRisk: true, exposure: 3, startBy: -3 });
    expect(assess({ x: 1, y: 3, z: 15 })).toEqual({ atRisk: false, exposure: -11, startBy: 11 });
  });

  it('boundary: X + Y = Z is not yet at risk', () => {
    expect(assess({ x: 7, y: 3, z: 10 }).atRisk).toBe(false);
    expect(assess({ x: 7, y: 3.01, z: 10 }).atRisk).toBe(true);
  });

  it('longer secrecy or slower migration never lowers the risk; a later CRQC never raises it', () => {
    for (let x = 0; x <= 30; x += 5) for (let y = 0; y <= 15; y += 3) for (let z = 1; z <= 30; z += 4) {
      const base = assess({ x, y, z });
      if (base.atRisk) {
        expect(assess({ x: x + 1, y, z }).atRisk).toBe(true);
        expect(assess({ x, y: y + 1, z }).atRisk).toBe(true);
      } else expect(assess({ x, y, z: z + 1 }).atRisk).toBe(false);
      expect(base.startBy + base.exposure).toBe(0);
    }
  });
});

describe('what can be harvested', () => {
  it('only quantum-breakable key exchange is harvestable; signatures and symmetric keys are not', () => {
    const harvestable = Object.entries(PROTECTIONS).filter(([, v]) => v.harvestable).map(([k]) => k).sort();
    expect(harvestable).toEqual(['ecdhe', 'rsa-kex']);
  });
});
