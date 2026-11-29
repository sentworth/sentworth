export const NODE_FLOOR = 22;

// One plain line for a Node that is too old, or null when this one will do.
export function tooOld(version: string, floor = NODE_FLOOR): string | null {
  const major = Number(version.split('.')[0]);
  return major >= floor
    ? null
    : `Sentworth needs Node ${String(floor)} or newer, and this is Node ${version}. Install a newer Node, then run it again.`;
}
