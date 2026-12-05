// Harvest now, decrypt later, as Mosca's inequality (Mosca 2018). X = years the data must stay confidential, Y = years
// it takes to migrate to post-quantum cryptography, Z = years until a cryptographically relevant quantum computer
// (CRQC). If X + Y > Z, data protected today with quantum-breakable key exchange is already exposed: it can be
// recorded now and decrypted when the CRQC arrives, before its secrecy expires. Z is not known; the reader picks it.
// Only confidentiality has this problem: a forged signature or certificate is useful only once it can be forged, so
// authentication can wait for the CRQC itself, while key exchange has to move first.

export interface Mosca { x: number; y: number; z: number }

/** Exposure window in years (> 0 means at risk), and the latest number of years from now to start migrating. */
export function assess({ x, y, z }: Mosca) {
  const exposure = x + y - z;
  return { atRisk: exposure > 0, exposure, startBy: z - x - y };
}

export type Protection = 'rsa-kex' | 'ecdhe' | 'mlkem' | 'hybrid' | 'aes128' | 'aes256' | 'ecdsa-sig' | 'mldsa-sig';
export interface ProtectionInfo { label: string; harvestable: boolean; why: string }

/** Whether traffic or data recorded today under each mechanism can be broken later by a CRQC. */
export const PROTECTIONS: Record<Protection, ProtectionInfo> = {
  'rsa-kex': { label: 'RSA key transport', harvestable: true, why: "Shor's algorithm factors the server key and recovers every recorded session key." },
  ecdhe: { label: 'ECDHE / X25519 key exchange', harvestable: true, why: "Shor's algorithm solves the discrete log from the recorded key shares, giving the session key." },
  mlkem: { label: 'ML-KEM key exchange', harvestable: false, why: 'No known quantum attack on Module-LWE beyond small speed-ups.' },
  hybrid: { label: 'X25519 + ML-KEM (hybrid)', harvestable: false, why: 'The session key needs both secrets; ML-KEM still holds after X25519 falls.' },
  aes128: { label: 'AES-128 (data at rest)', harvestable: false, why: "Grover halves the key's bits of security to about 64; still a long serial computation, but less margin than AES-256." },
  aes256: { label: 'AES-256 (data at rest)', harvestable: false, why: 'Grover leaves about 128 bits of security.' },
  'ecdsa-sig': { label: 'ECDSA / RSA signatures', harvestable: false, why: 'Breakable by Shor, but a signature only matters when it can be forged: recording old ones gains nothing. Migrate before a quantum computer arrives, not necessarily now.' },
  'mldsa-sig': { label: 'ML-DSA signatures', harvestable: false, why: 'Lattice signatures with no known quantum break.' },
};

/** Example data lifetimes (X, years), for the scenario table. Rough orders of magnitude, not regulations. */
export const EXAMPLES: { label: string; x: number }[] = [
  { label: 'a web session cookie', x: 0.1 },
  { label: 'a credit card number', x: 4 },
  { label: 'trade secrets', x: 10 },
  { label: 'medical records', x: 25 },
  { label: 'diplomatic cables', x: 50 },
];
