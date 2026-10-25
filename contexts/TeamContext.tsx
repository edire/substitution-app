import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import * as Crypto from 'expo-crypto';
import { Team, Player, GameRecord, PlayerGameStats } from '../types';
import { loadTeams, saveTeams } from '../services/storage';

interface TeamContextValue {
  teams: Team[];
  loading: boolean;
  createTeam: (name: string) => Promise<Team>;
  deleteTeam: (teamId: string) => Promise<void>;
  updateTeam: (team: Team) => Promise<void>;
  getTeam: (teamId: string) => Team | undefined;
  addPlayer: (teamId: string, playerName: string) => Promise<void>;
  removePlayer: (teamId: string, playerId: string) => Promise<void>;
  updatePlayerSeasonTime: (teamId: string, playerId: string, additionalSeconds: number) => Promise<void>;
  setPlayerSeasonTime: (teamId: string, playerId: string, totalSeconds: number) => Promise<void>;
  setPlayerSeasonGoals: (teamId: string, playerId: string, totalGoals: number) => Promise<void>;
  incrementPlayerGoals: (teamId: string, playerId: string) => Promise<void>;
  setPlayerNoGoalie: (teamId: string, playerId: string, noGoalie: boolean) => Promise<void>;
  addGameRecord: (teamId: string, playerStats: PlayerGameStats[]) => Promise<void>;
  upsertGameRecord: (teamId: string, record: GameRecord) => Promise<void>;
  updateGameRecord: (teamId: string, gameId: string, playerStats: PlayerGameStats[]) => Promise<void>;
  deleteGameRecord: (teamId: string, gameId: string) => Promise<void>;
  resetTeamTimers: (teamId: string) => Promise<void>;
}

const TeamContext = createContext<TeamContextValue | undefined>(undefined);

export function TeamProvider({ children }: { children: ReactNode }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  // Load teams from storage on mount
  useEffect(() => {
    loadTeamsFromStorage();
  }, []);

  async function loadTeamsFromStorage() {
    try {
      const loadedTeams = await loadTeams();
      // Migrate old data: fill in stat fields added in later versions (goals, assists, saves) and gameHistory
      const migratedTeams = loadedTeams.map(team => ({
        ...team,
        players: team.players.map(player => ({
          ...player,
          seasonGoals: player.seasonGoals ?? 0,
          currentGameGoals: player.currentGameGoals ?? 0,
          currentGameAssists: player.currentGameAssists ?? 0,
          currentGameSaves: player.currentGameSaves ?? 0,
        })),
        gameHistory: (team.gameHistory ?? []).map(game => ({
          ...game,
          playerStats: game.playerStats.map(ps => ({
            ...ps,
            assists: ps.assists ?? 0,
            saves: ps.saves ?? 0,
          })),
        })),
      }));
      setTeams(migratedTeams);
    } catch (error) {
      console.error('Error loading teams:', error);
    } finally {
      setLoading(false);
    }
  }

  async function persistTeams(updatedTeams: Team[]) {
    await saveTeams(updatedTeams);
    setTeams(updatedTeams);
  }

  async function createTeam(name: string): Promise<Team> {
    const newTeam: Team = {
      id: Crypto.randomUUID(),
      name,
      players: [],
      gameHistory: [],
      createdAt: Date.now(),
      lastModified: Date.now(),
    };
    const updatedTeams = [...teams, newTeam];
    await persistTeams(updatedTeams);
    return newTeam;
  }

  async function deleteTeam(teamId: string): Promise<void> {
    const updatedTeams = teams.filter(team => team.id !== teamId);
    await persistTeams(updatedTeams);
  }

  async function updateTeam(updatedTeam: Team): Promise<void> {
    const updatedTeams = teams.map(team =>
      team.id === updatedTeam.id ? { ...updatedTeam, lastModified: Date.now() } : team
    );
    await persistTeams(updatedTeams);
  }

  function getTeam(teamId: string): Team | undefined {
    return teams.find(team => team.id === teamId);
  }

  async function addPlayer(teamId: string, playerName: string): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const newPlayer: Player = {
      id: Crypto.randomUUID(),
      name: playerName,
      seasonTotalSeconds: 0,
      currentGameSeconds: 0,
      seasonGoals: 0,
      currentGameGoals: 0,
      currentGameAssists: 0,
      currentGameSaves: 0,
    };

    const updatedTeam = {
      ...team,
      players: [...team.players, newPlayer],
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function removePlayer(teamId: string, playerId: string): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const updatedTeam = {
      ...team,
      players: team.players.filter(p => p.id !== playerId),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function updatePlayerSeasonTime(
    teamId: string,
    playerId: string,
    additionalSeconds: number
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const updatedTeam = {
      ...team,
      players: team.players.map(p =>
        p.id === playerId
          ? { ...p, seasonTotalSeconds: p.seasonTotalSeconds + additionalSeconds }
          : p
      ),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function setPlayerSeasonTime(
    teamId: string,
    playerId: string,
    totalSeconds: number
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const updatedTeam = {
      ...team,
      players: team.players.map(p =>
        p.id === playerId
          ? { ...p, seasonTotalSeconds: totalSeconds }
          : p
      ),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function setPlayerSeasonGoals(
    teamId: string,
    playerId: string,
    totalGoals: number
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const player = team.players.find(p => p.id === playerId);
    console.log(`Setting season goals for ${player?.name} to ${totalGoals}`);

    const updatedTeam = {
      ...team,
      players: team.players.map(p =>
        p.id === playerId
          ? { ...p, seasonGoals: totalGoals }
          : p
      ),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
    console.log(`Season goals set successfully for ${player?.name}`);
  }

  async function incrementPlayerGoals(
    teamId: string,
    playerId: string
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const player = team.players.find(p => p.id === playerId);
    console.log(`Incrementing goals for ${player?.name}, current: ${player?.seasonGoals || 0}`);

    const updatedTeam = {
      ...team,
      players: team.players.map(p =>
        p.id === playerId
          ? { ...p, seasonGoals: (p.seasonGoals || 0) + 1 }
          : p
      ),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
    const updatedPlayer = updatedTeam.players.find(p => p.id === playerId);
    console.log(`Goals incremented to: ${updatedPlayer?.seasonGoals}`);
  }

  async function setPlayerNoGoalie(
    teamId: string,
    playerId: string,
    noGoalie: boolean
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    await updateTeam({
      ...team,
      players: team.players.map(p => (p.id === playerId ? { ...p, noGoalie } : p)),
    });
  }

  async function addGameRecord(
    teamId: string,
    playerStats: PlayerGameStats[]
  ): Promise<void> {
    console.log('addGameRecord called with:', { teamId, playerStats });
    const team = teams.find(t => t.id === teamId);
    if (!team) {
      console.error('Team not found:', teamId);
      throw new Error('Team not found');
    }

    const newGameRecord: GameRecord = {
      id: Crypto.randomUUID(),
      date: Date.now(),
      playerStats,
    };

    console.log('Creating game record:', newGameRecord);

    const updatedTeam = {
      ...team,
      gameHistory: [...team.gameHistory, newGameRecord],
      lastModified: Date.now(),
    };

    console.log('Updated team game history length:', updatedTeam.gameHistory.length);
    await updateTeam(updatedTeam);
    console.log('Game record saved to team');
  }

  async function upsertGameRecord(teamId: string, record: GameRecord): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const existing = team.gameHistory.find(g => g.id === record.id);
    const updatedHistory = existing
      ? team.gameHistory.map(g => (g.id === record.id ? record : g))
      : [...team.gameHistory, record];

    const updatedTeam = {
      ...team,
      gameHistory: updatedHistory,
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function updateGameRecord(
    teamId: string,
    gameId: string,
    playerStats: PlayerGameStats[]
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const updatedTeam = {
      ...team,
      gameHistory: team.gameHistory.map(game =>
        game.id === gameId
          ? { ...game, playerStats }
          : game
      ),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function deleteGameRecord(
    teamId: string,
    gameId: string
  ): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const updatedTeam = {
      ...team,
      gameHistory: team.gameHistory.filter(game => game.id !== gameId),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  async function resetTeamTimers(teamId: string): Promise<void> {
    const team = teams.find(t => t.id === teamId);
    if (!team) throw new Error('Team not found');

    const updatedTeam = {
      ...team,
      players: team.players.map(p => ({
        ...p,
        seasonTotalSeconds: 0,
        currentGameSeconds: 0,
        seasonGoals: 0,
        currentGameGoals: 0,
        currentGameAssists: 0,
        currentGameSaves: 0,
        currentGameGoalieSeconds: 0,
      })),
      lastModified: Date.now(),
    };

    await updateTeam(updatedTeam);
  }

  const value: TeamContextValue = {
    teams,
    loading,
    createTeam,
    deleteTeam,
    updateTeam,
    getTeam,
    addPlayer,
    removePlayer,
    updatePlayerSeasonTime,
    setPlayerSeasonTime,
    setPlayerSeasonGoals,
    incrementPlayerGoals,
    setPlayerNoGoalie,
    addGameRecord,
    upsertGameRecord,
    updateGameRecord,
    deleteGameRecord,
    resetTeamTimers,
  };

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeams() {
  const context = useContext(TeamContext);
  if (context === undefined) {
    throw new Error('useTeams must be used within a TeamProvider');
  }
  return context;
}
