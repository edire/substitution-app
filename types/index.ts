export interface Player {
  id: string;
  name: string;
  seasonTotalSeconds: number;      // Total time played across all games this season
  currentGameSeconds: number;       // Time played in current game (reset each game)
  seasonGoals: number;              // Total goals scored this season
  currentGameGoals: number;         // Goals scored in current game (reset each game)
  currentGameAssists: number;       // Assists in current game (reset each game)
  currentGameSaves: number;         // Epic saves in current game (reset each game)
  currentGameGoalieSeconds?: number; // Time in goal in current game (reset each game)
  noGoalie?: boolean;               // Never picked for goalie rotation
}

export interface PlayerGameStats {
  playerId: string;
  playerName: string;
  secondsPlayed: number;
  goalsScored: number;
  assists: number;
  saves: number;                    // Epic saves
  goalieSeconds?: number;           // Time in goal (part of secondsPlayed)
}

export interface GameRecord {
  id: string;
  date: number;                     // Timestamp of game start
  playerStats: PlayerGameStats[];
  endedAt?: number;                 // Set when End Game is tapped; absent while in progress
  resume?: GameResumeState;         // Snapshot for continuing the game (absent on pre-1.2 records)
}

// Everything beyond playerStats needed to put a game back on screen exactly as it was
export interface GameResumeState {
  config: GameConfig;               // subIntervalMinutes reflects any mid-game edit
  fieldPlayerIds: string[];
  benchPlayerIds: string[];
  playersWhoLeft: string[];
  timerSeconds: number;             // Countdown value; negative when overdue
  elapsedSeconds: number;           // Total game clock time run so far
  nextSubOverride?: NextSubOverride; // Coach's pick for the upcoming sub, if edited
  goalieId?: string | null;         // Player in goal now
  nextGoalieId?: string | null;     // Goalie after the next sub; null = keep the current one
  subsSinceGoalieChange?: number;
  slotIds?: (string | null)[];      // Outfield positions in formation order (back line first)
}

// Replaces the automatic next-sub suggestion until the next Sub Now
export interface NextSubOverride {
  inIds: string[];
  outIds: string[];
}

export interface Team {
  id: string;
  name: string;
  players: Player[];
  gameHistory: GameRecord[];        // History of all games
  createdAt: number;                // Timestamp
  lastModified: number;             // Timestamp
  lastGameSetup?: GameSetupDefaults; // Game setup choices, reused for the next game
}

export type GameSetupDefaults = Pick<
  GameConfig,
  'subIntervalMinutes' | 'fieldPlayerCount' | 'hasGoalie' | 'goalieEverySubs' | 'formation'
>;

export interface GameConfig {
  teamId: string;
  subIntervalMinutes: number;       // Minutes between substitutions
  fieldPlayerCount: number;         // Number of players on field, including the goalie
  absentPlayerIds: string[];        // Players not playing today
  hasGoalie?: boolean;
  goalieEverySubs?: number;         // Goalie changes at every Nth sub
  formation?: number[];             // Players per line, back to front (e.g. [3, 2, 2]); absent = simple list
}

export interface GameState {
  config: GameConfig;
  fieldPlayers: Player[];           // Currently on field
  benchPlayers: Player[];           // Currently on bench
  nextSubIn: Player[];              // Who will substitute in next
  nextSubOut: Player[];             // Who will substitute out next
  timerSeconds: number;             // Current countdown timer value
  isTimerRunning: boolean;
  hasTimerExpired: boolean;         // Triggers beep and background color change
  gameStartedAt: number | null;    // Timestamp when game started
}

export type PlayerLocation = 'field' | 'bench';
