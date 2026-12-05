// A qubit's Bloch vector drawn on a sphere (oblique projection: |0⟩ up, |+⟩ towards the viewer-left, |+i⟩ right), with
// its coordinates and length. Length 1 is a pure state of its own; shorter means the qubit is entangled with others.
import { bloch, type State } from './quantum';

export const fmt = (x: number) => (Math.abs(x) < 5e-10 ? '0' : x.toFixed(3));

export function BlochSphere({ s, q, label }: { s: State; q: number; label: string }) {
  const { x, y, z } = bloch(s, q);
  const R = 70, cx = 90, cy = 88;
  const P = (px: number, py: number, pz: number) => [cx + R * (py - 0.42 * px), cy + R * (-pz + 0.32 * px)];
  const eq = Array.from({ length: 49 }, (_, i) => { const t = (i / 48) * 2 * Math.PI; return P(Math.cos(t), Math.sin(t), 0).join(','); }).join(' ');
  const [tx, ty] = P(x, y, z);
  const len = Math.hypot(x, y, z);
  return (
    <figure className="qb-bloch">
      <svg viewBox="0 0 180 180" role="img" aria-label={`${label}: Bloch vector (${fmt(x)}, ${fmt(y)}, ${fmt(z)})`}>
        <circle cx={cx} cy={cy} r={R} className="sph" />
        <polyline points={eq} className="eq" />
        <line x1={cx} y1={cy - R} x2={cx} y2={cy + R} className="ax" />
        <text x={cx} y={cy - R - 5} textAnchor="middle">|0⟩</text><text x={cx} y={cy + R + 13} textAnchor="middle">|1⟩</text>
        <text x={P(1, 0, 0)[0] - 4} y={P(1, 0, 0)[1] + 12} textAnchor="middle">|+⟩</text><text x={P(0, 1, 0)[0] + 8} y={P(0, 1, 0)[1] + 4}>|+i⟩</text>
        <line x1={cx} y1={cy} x2={tx} y2={ty} className="vec" />
        <circle cx={tx} cy={ty} r={4.5} className="tip" />
      </svg>
      <figcaption>{label}: ({fmt(x)}, {fmt(y)}, {fmt(z)}) · length {fmt(len)}</figcaption>
    </figure>
  );
}
