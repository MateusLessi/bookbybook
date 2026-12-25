/**
 * Hybrid Logical Clock (Kulkarni et al.): physical time + counter + node id.
 * Orders events across devices even when their clocks disagree, and every
 * timestamp a device issues is greater than any it has seen. Encoded as a
 * fixed-width string so plain string comparison gives the order.
 */
export interface Hlc {
  wall: number;
  counter: number;
  node: string;
}

const MAX_DRIFT_MS = 24 * 60 * 60 * 1000;

export function encodeHlc(h: Hlc): string {
  return `${String(h.wall).padStart(15, '0')}-${String(h.counter).padStart(5, '0')}-${h.node}`;
}

export function decodeHlc(s: string): Hlc | null {
  const m = /^(\d{15})-(\d{5})-([\w-]{1,64})$/.exec(s);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return { wall: Number(m[1]), counter: Number(m[2]), node: m[3] };
}

/** Next timestamp for a local event. */
export function tickHlc(last: Hlc, now: number): Hlc {
  if (now > last.wall) return { wall: now, counter: 0, node: last.node };
  return { wall: last.wall, counter: last.counter + 1, node: last.node };
}

/**
 * Advances the local clock after seeing a remote timestamp. A remote clock
 * more than a day ahead is not followed (a broken device must not freeze the
 * others' clocks); its record still merges by string order.
 */
export function receiveHlc(local: Hlc, remote: Hlc, now: number): Hlc {
  const remoteWall = remote.wall - now > MAX_DRIFT_MS ? now : remote.wall;
  const wall = Math.max(local.wall, remoteWall, now);
  let counter = 0;
  if (wall === local.wall && wall === remoteWall) counter = Math.max(local.counter, remote.counter) + 1;
  else if (wall === local.wall) counter = local.counter + 1;
  else if (wall === remoteWall) counter = remote.counter + 1;
  return { wall, counter, node: local.node };
}
