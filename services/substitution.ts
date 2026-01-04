import { Player, GameConfig } from '../types';

/**
 * Initialize game positions based on season total time
 * Players with least season time start on field first
 */
export function initializeGamePositions(
  availablePlayers: Player[],
  fieldPlayerCount: number
): { fieldPlayers: Player[]; benchPlayers: Player[] } {
  // Sort by season time (ascending) - least time first
  // For tied times, sort by ID for consistency
  const sortedPlayers = [...availablePlayers].sort((a, b) => {
    if (a.seasonTotalSeconds === b.seasonTotalSeconds) {
      return a.id.localeCompare(b.id); // Stable sort by ID
    }
    return a.seasonTotalSeconds - b.seasonTotalSeconds;
  });

  // First N players go to field
  const fieldPlayers = sortedPlayers.slice(0, fieldPlayerCount);
  // Remaining go to bench
  const benchPlayers = sortedPlayers.slice(fieldPlayerCount);

  return { fieldPlayers, benchPlayers };
}

/**
 * Calculate who should substitute in and out next
 * - Sub IN: Players from bench with least current game time
 * - Sub OUT: Players from field with most current game time
 */
export function calculateNextSub(
  fieldPlayers: Player[],
  benchPlayers: Player[],
  fieldPlayerCount: number
): { nextSubIn: Player[]; nextSubOut: Player[] } {
  // If bench is empty, no substitutions
  if (benchPlayers.length === 0) {
    return { nextSubIn: [], nextSubOut: [] };
  }

  // Determine how many players will sub
  const subCount = Math.min(benchPlayers.length, fieldPlayerCount);

  // WHO SUBS IN: From bench
  let nextSubIn: Player[];
  if (benchPlayers.length <= fieldPlayerCount) {
    // All bench players sub in
    nextSubIn = [...benchPlayers];
  } else {
    // Sort bench by current game time only, ascending
    const sortedBench = [...benchPlayers].sort((a, b) => {
      if (a.currentGameSeconds === b.currentGameSeconds) {
        return a.id.localeCompare(b.id); // Stable sort by ID
      }
      return a.currentGameSeconds - b.currentGameSeconds;
    });
    // Take first fieldPlayerCount players
    nextSubIn = sortedBench.slice(0, fieldPlayerCount);
  }

  // WHO SUBS OUT: From field
  // Sort by current game time (descending) - longest playing subs out
  const sortedField = [...fieldPlayers].sort((a, b) => {
    if (b.currentGameSeconds === a.currentGameSeconds) {
      return a.id.localeCompare(b.id); // Stable sort by ID
    }
    return b.currentGameSeconds - a.currentGameSeconds;
  });
  // Take first subCount players (those who have played longest)
  const nextSubOut = sortedField.slice(0, subCount);

  return { nextSubIn, nextSubOut };
}

/**
 * Execute a substitution
 * Moves nextSubOut players from field to bench
 * Moves nextSubIn players from bench to field
 * Returns new arrays for field and bench
 */
export function executeSubstitution(
  fieldPlayers: Player[],
  benchPlayers: Player[],
  nextSubIn: Player[],
  nextSubOut: Player[]
): { fieldPlayers: Player[]; benchPlayers: Player[] } {
  const subOutIds = new Set(nextSubOut.map(p => p.id));
  const subInIds = new Set(nextSubIn.map(p => p.id));

  // Remove subbing out players from field, add subbing in players
  const newFieldPlayers = [
    ...fieldPlayers.filter(p => !subOutIds.has(p.id)),
    ...nextSubIn,
  ];

  // Remove subbing in players from bench, add subbing out players
  const newBenchPlayers = [
    ...benchPlayers.filter(p => !subInIds.has(p.id)),
    ...nextSubOut,
  ];

  return {
    fieldPlayers: newFieldPlayers,
    benchPlayers: newBenchPlayers,
  };
}

/**
 * Manually move a player from field to bench or vice versa
 * Does not affect timer
 * Returns updated arrays
 */
export function manualMovePlayer(
  fieldPlayers: Player[],
  benchPlayers: Player[],
  playerId: string,
  fromLocation: 'field' | 'bench'
): { fieldPlayers: Player[]; benchPlayers: Player[] } {
  if (fromLocation === 'field') {
    // Move from field to bench
    const player = fieldPlayers.find(p => p.id === playerId);
    if (!player) return { fieldPlayers, benchPlayers };

    return {
      fieldPlayers: fieldPlayers.filter(p => p.id !== playerId),
      benchPlayers: [...benchPlayers, player],
    };
  } else {
    // Move from bench to field
    const player = benchPlayers.find(p => p.id === playerId);
    if (!player) return { fieldPlayers, benchPlayers };

    return {
      fieldPlayers: [...fieldPlayers, player],
      benchPlayers: benchPlayers.filter(p => p.id !== playerId),
    };
  }
}

/**
 * Update current game seconds for all field players
 * Call this every second while timer is running
 */
export function incrementFieldPlayerTimes(fieldPlayers: Player[]): Player[] {
  return fieldPlayers.map(p => ({
    ...p,
    currentGameSeconds: p.currentGameSeconds + 1,
  }));
}

/**
 * Reset current game seconds and goals for all players
 * Call this when starting a new game
 */
export function resetCurrentGameTimes(players: Player[]): Player[] {
  return players.map(p => ({
    ...p,
    currentGameSeconds: 0,
    currentGameGoals: 0,
  }));
}
