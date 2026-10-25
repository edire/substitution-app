import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Stack } from 'expo-router';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { radius, shadow, type } from '../../constants/theme';
import { formatDuration } from '../../utils/time';
import { GameRecord } from '../../types';
import { GameCard, getContinuableGameId } from '../../components/GameCard';
import { EditGameStatsModal } from '../../components/EditGameStatsModal';

export default function StatsScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { getTeam, deleteGameRecord } = useTeams();
  const router = useRouter();
  const team = getTeam(teamId);
  const [editingGame, setEditingGame] = useState<GameRecord | null>(null);

  useEffect(() => {
    console.log('Stats page mounted/updated, team:', team?.name, 'game history length:', team?.gameHistory?.length);
  }, [team]);

  if (!team) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Team not found</Text>
      </View>
    );
  }

  console.log('Stats page - Team game history length:', team.gameHistory?.length || 0);

  // Calculate season totals from game history (source of truth)
  const playerSeasonStats = team.players.map(player => {
    const playerGames = (team.gameHistory || []).filter(game =>
      game.playerStats.some(ps => ps.playerId === player.id)
    );

    const seasonTotalSeconds = playerGames.reduce((total, game) => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return total + (playerStats?.secondsPlayed || 0);
    }, 0);

    const seasonGoals = playerGames.reduce((total, game) => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return total + (playerStats?.goalsScored || 0);
    }, 0);

    const seasonAssists = playerGames.reduce((total, game) => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return total + (playerStats?.assists || 0);
    }, 0);

    const seasonSaves = playerGames.reduce((total, game) => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return total + (playerStats?.saves || 0);
    }, 0);

    const seasonGoalieSeconds = playerGames.reduce((total, game) => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return total + (playerStats?.goalieSeconds || 0);
    }, 0);

    const gamesPlayed = playerGames.filter(game => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return (playerStats?.secondsPlayed || 0) > 0;
    }).length;

    const hatTricks = playerGames.filter(game => {
      const playerStats = game.playerStats.find(ps => ps.playerId === player.id);
      return (playerStats?.goalsScored || 0) >= 3;
    }).length;

    return {
      ...player,
      seasonTotalSeconds,
      seasonGoals,
      seasonAssists,
      seasonSaves,
      seasonGoalieSeconds,
      totalGames: gamesPlayed,
      hatTricks,
    };
  });

  // Leaders first: goals, then assists, then saves; time played breaks ties
  playerSeasonStats.sort(
    (a, b) =>
      b.seasonGoals - a.seasonGoals ||
      b.seasonAssists - a.seasonAssists ||
      b.seasonSaves - a.seasonSaves ||
      b.seasonTotalSeconds - a.seasonTotalSeconds
  );

  console.log('Calculated season stats:', playerSeasonStats.map(p => ({
    name: p.name,
    seasonGoals: p.seasonGoals,
    seasonSeconds: p.seasonTotalSeconds,
    games: p.totalGames
  })));

  // Sort game history by date (most recent first)
  const sortedGameHistory = [...(team.gameHistory || [])].sort((a, b) => b.date - a.date);
  const continuableGameId = getContinuableGameId(team.gameHistory || []);

  function handleDeleteGame(gameId: string) {
    Alert.alert(
      'Delete Game',
      'Are you sure you want to delete this game record?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteGameRecord(teamId, gameId);
              Alert.alert('Success', 'Game record deleted');
            } catch (error) {
              Alert.alert('Error', 'Failed to delete game record');
            }
          },
        },
      ]
    );
  }

  function handleContinueGame(game: GameRecord) {
    const resume = () =>
      router.push({ pathname: `/game/${teamId}`, params: { resumeGameId: game.id } });

    // An in-progress game (app closed mid-game) just reopens; an ended one is confirmed
    if (!game.endedAt) {
      resume();
      return;
    }
    Alert.alert('Continue Game', 'Reopen this game and pick up where it left off?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: resume },
    ]);
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: `${team.name} · Stats`,
          headerShown: true,
        }}
      />
      <ScrollView style={styles.container}>
        {/* Season Totals Section */}
        <View style={styles.section}>
        <Text style={styles.sectionTitle}>Season Totals</Text>
        {playerSeasonStats.map(player => (
          <View key={player.id} style={styles.playerCard}>
            <View style={styles.playerInfo}>
              <Text style={styles.playerName}>{player.name}</Text>
              <Text style={styles.playerStats}>
                {formatDuration(player.seasonTotalSeconds)} · {player.totalGames} {player.totalGames === 1 ? 'game' : 'games'}
                {player.seasonGoalieSeconds > 0 && ` · 🥅 ${formatDuration(player.seasonGoalieSeconds)}`}
              </Text>
              <Text style={styles.playerStats}>
                ⚽ {player.seasonGoals}   👟 {player.seasonAssists}   🧤 {player.seasonSaves}
                {player.hatTricks > 0 && `   🎩 ${player.hatTricks} hat ${player.hatTricks === 1 ? 'trick' : 'tricks'}`}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {/* Game History Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Game History</Text>
        {sortedGameHistory.length === 0 ? (
          <Text style={styles.emptyText}>No games played yet</Text>
        ) : (
          sortedGameHistory.map(game => (
            <GameCard
              key={game.id}
              game={game}
              canContinue={game.id === continuableGameId}
              onContinue={() => handleContinueGame(game)}
              onEdit={() => setEditingGame(game)}
              onDelete={() => handleDeleteGame(game.id)}
              showPlayerBreakdown={true}
            />
          ))
        )}
      </View>
      </ScrollView>

      <EditGameStatsModal
        teamId={teamId}
        game={editingGame}
        onClose={() => setEditingGame(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.backgroundGray,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 16,
    color: colors.error,
  },
  section: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  sectionTitle: {
    ...type.overline,
    marginBottom: 10,
    marginLeft: 4,
  },
  playerCard: {
    backgroundColor: colors.card,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    marginBottom: 8,
    ...shadow.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  playerInfo: {
    flex: 1,
  },
  playerName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 3,
  },
  playerStats: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 1,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 20,
  },
});
