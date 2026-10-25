import { Player, GameRecord } from '../types';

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
 * - With a goalie: the goalie stays on. At a goalie change the new goalie stays
 *   on (or comes on from the bench, which costs one extra field player) and the
 *   old goalie joins the outfield players who may come off.
 */
export function calculateNextSub(
  fieldPlayers: Player[],
  benchPlayers: Player[],
  fieldPlayerCount: number,
  goalie?: { currentId: string | null; nextId: string | null }
): { nextSubIn: Player[]; nextSubOut: Player[] } {
  const changingTo =
    goalie?.nextId && goalie.nextId !== goalie.currentId ? goalie.nextId : null;
  const stayingGoalieId = changingTo ?? goalie?.currentId ?? null;
  const incomingGoalie = changingTo ? benchPlayers.find(p => p.id === changingTo) : undefined;

  const rotationField = fieldPlayers.filter(p => p.id !== stayingGoalieId);
  const rotationBench = benchPlayers.filter(p => p.id !== changingTo);
  const outfieldSpots = goalie ? fieldPlayerCount - 1 : fieldPlayerCount;
  const extraOut = incomingGoalie ? 1 : 0;

  // If bench is empty, no substitutions
  if (rotationBench.length === 0 && !incomingGoalie) {
    return { nextSubIn: [], nextSubOut: [] };
  }

  // Determine how many players will sub
  const subCount = Math.max(
    0,
    Math.min(rotationBench.length, outfieldSpots, rotationField.length - extraOut)
  );

  // WHO SUBS IN: bench players with the least current game time
  const sortedBench = [...rotationBench].sort((a, b) => {
    if (a.currentGameSeconds === b.currentGameSeconds) {
      return a.id.localeCompare(b.id); // Stable sort by ID
    }
    return a.currentGameSeconds - b.currentGameSeconds;
  });
  const nextSubIn = [
    ...(incomingGoalie ? [incomingGoalie] : []),
    ...sortedBench.slice(0, subCount),
  ];

  // WHO SUBS OUT: From field
  // Sort by current game time (descending) - longest playing subs out
  const sortedField = [...rotationField].sort((a, b) => {
    if (b.currentGameSeconds === a.currentGameSeconds) {
      return a.id.localeCompare(b.id); // Stable sort by ID
    }
    return b.currentGameSeconds - a.currentGameSeconds;
  });
  const nextSubOut = sortedField.slice(0, subCount + extraOut);

  return { nextSubIn, nextSubOut };
}

/**
 * Pick the next goalie: whoever hasn't been in goal this game, then the least
 * total goalie time (season + this game, to the minute). Ties are random.
 * Players marked noGoalie are skipped. Returns null if nobody is eligible.
 */
export function pickGoalie(
  candidates: Player[],
  seasonGoalieSeconds: Map<string, number>
): Player | null {
  const eligible = candidates.filter(p => !p.noGoalie);
  if (eligible.length === 0) return null;

  const rank = (p: Player) => {
    const game = p.currentGameGoalieSeconds || 0;
    const totalMinutes = Math.floor(((seasonGoalieSeconds.get(p.id) || 0) + game) / 60);
    return [game > 0 ? 1 : 0, totalMinutes];
  };
  const best = eligible.reduce((min, p) => {
    const [a1, a2] = rank(p);
    const [b1, b2] = rank(min);
    return a1 < b1 || (a1 === b1 && a2 < b2) ? p : min;
  });
  const [best1, best2] = rank(best);
  const tied = eligible.filter(p => {
    const [r1, r2] = rank(p);
    return r1 === best1 && r2 === best2;
  });
  return tied[Math.floor(Math.random() * tied.length)];
}

/** Season goalie seconds per player from game history, leaving out one game (the live one) */
export function seasonGoalieSeconds(
  games: GameRecord[],
  excludeGameId?: string
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const game of games) {
    if (game.id === excludeGameId) continue;
    for (const ps of game.playerStats) {
      if (ps.goalieSeconds) totals.set(ps.playerId, (totals.get(ps.playerId) || 0) + ps.goalieSeconds);
    }
  }
  return totals;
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
 * Reset current game seconds, goals, assists and saves for all players
 * Call this when starting a new game
 */
export function resetCurrentGameTimes(players: Player[]): Player[] {
  return players.map(p => ({
    ...p,
    currentGameSeconds: 0,
    currentGameGoals: 0,
    currentGameAssists: 0,
    currentGameSaves: 0,
    currentGameGoalieSeconds: 0,
  }));
}
