export interface Player {
  id: string;
  name: string;
  seasonTotalSeconds: number;      // Total time played across all games this season
  currentGameSeconds: number;       // Time played in current game (reset each game)
  seasonGoals: number;              // Total goals scored this season
  currentGameGoals: number;         // Goals scored in current game (reset each game)
}

export interface PlayerGameStats {
  playerId: string;
  playerName: string;
  secondsPlayed: number;
  goalsScored: number;
}

export interface GameRecord {
  id: string;
  date: number;                     // Timestamp of game start
  playerStats: PlayerGameStats[];
}

export interface Team {
  id: string;
  name: string;
  players: Player[];
  gameHistory: GameRecord[];        // History of all games
  createdAt: number;                // Timestamp
  lastModified: number;             // Timestamp
}

export interface GameConfig {
  teamId: string;
  subIntervalMinutes: number;       // Minutes between substitutions
  fieldPlayerCount: number;         // Number of players on field
  absentPlayerIds: string[];        // Players not playing today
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
