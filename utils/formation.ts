// Formations are players per line, back to front: [3, 2, 2] is 3 defenders, 2 mids, 2 forwards

export const LINE_NAMES = ['Defense', 'Midfield', 'Forward'];

// Common three-line shapes by outfield player count
const PRESETS: Record<number, number[][]> = {
  3: [[1, 1, 1]],
  4: [[2, 1, 1], [1, 2, 1], [1, 1, 2]],
  5: [[2, 2, 1], [2, 1, 2], [1, 2, 2], [3, 1, 1]],
  6: [[2, 3, 1], [3, 2, 1], [2, 2, 2], [3, 1, 2]],
  7: [[3, 2, 2], [2, 3, 2], [3, 3, 1], [2, 2, 3]],
  8: [[3, 3, 2], [3, 4, 1], [4, 3, 1], [2, 4, 2]],
  9: [[4, 3, 2], [3, 4, 2], [4, 4, 1], [3, 3, 3]],
  10: [[4, 4, 2], [4, 3, 3], [3, 5, 2], [4, 5, 1]],
};

export function formationPresets(outfieldCount: number): number[][] {
  return PRESETS[outfieldCount] ?? [defaultFormation(outfieldCount)];
}

/** A balanced three-line shape for any count, extra players going to the back */
export function defaultFormation(outfieldCount: number): number[] {
  const preset = PRESETS[outfieldCount]?.[0];
  if (preset) return preset;
  const base = Math.floor(outfieldCount / 3);
  const extra = outfieldCount % 3;
  return [0, 1, 2].map(i => base + (i < extra ? 1 : 0));
}

export function formatFormation(formation: number[]): string {
  return formation.join('-');
}

export function formationSize(formation: number[]): number {
  return formation.reduce((total, n) => total + n, 0);
}

/**
 * Bring slot assignments in line with who's actually in the outfield: players
 * keep their spots, anyone gone frees theirs, and newcomers fill open spots
 * from the back line forward. Players beyond the formation's size are left
 * out (shown as extras).
 */
export function syncSlots(
  slots: (string | null)[],
  outfieldIds: string[],
  size: number
): (string | null)[] {
  const onField = new Set(outfieldIds);
  const placed = new Set<string>();
  const next = Array.from({ length: size }, (_, i) => {
    const id = slots[i];
    if (!id || !onField.has(id) || placed.has(id)) return null;
    placed.add(id);
    return id;
  });
  for (const id of outfieldIds) {
    if (placed.has(id)) continue;
    const open = next.indexOf(null);
    if (open < 0) break;
    next[open] = id;
    placed.add(id);
  }
  return next;
}

/** Slot indexes for each line, back line first */
export function lineSlotIndexes(formation: number[]): number[][] {
  let start = 0;
  return formation.map(count => {
    const indexes = Array.from({ length: count }, (_, i) => start + i);
    start += count;
    return indexes;
  });
}
