import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { formatDuration } from '../../utils/time';
import { GameRecord, Player, PlayerGameStats } from '../../types';

export default function StatsScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { getTeam, deleteGameRecord, updateGameRecord } = useTeams();
  const team = getTeam(teamId);
  const [editingGame, setEditingGame] = useState<GameRecord | null>(null);
  const [editingGameStats, setEditingGameStats] = useState<PlayerGameStats[]>([]);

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
      totalGames: gamesPlayed,
      hatTricks,
    };
  });

  console.log('Calculated season stats:', playerSeasonStats.map(p => ({
    name: p.name,
    seasonGoals: p.seasonGoals,
    seasonSeconds: p.seasonTotalSeconds,
    games: p.totalGames
  })));

  // Sort game history by date (most recent first)
  const sortedGameHistory = [...(team.gameHistory || [])].sort((a, b) => b.date - a.date);

  function formatDate(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  function formatTime(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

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

  function handleEditGame(game: GameRecord) {
    setEditingGame(game);
    setEditingGameStats([...game.playerStats]);
  }

  async function handleSaveGameStats() {
    if (!editingGame) return;

    try {
      await updateGameRecord(teamId, editingGame.id, editingGameStats);
      setEditingGame(null);
      Alert.alert('Success', 'Game stats updated');
    } catch (error) {
      Alert.alert('Error', 'Failed to update game stats');
    }
  }

  function updateGamePlayerStat(playerId: string, field: 'secondsPlayed' | 'goalsScored', value: string) {
    setEditingGameStats(prev =>
      prev.map(ps =>
        ps.playerId === playerId
          ? {
              ...ps,
              [field]:
                field === 'secondsPlayed'
                  ? parseInt(value) * 60 || 0 // Convert minutes to seconds
                  : parseInt(value) || 0,
            }
          : ps
      )
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: `${team.name} - Stats`,
          headerShown: true,
        }}
      />
      <ScrollView style={styles.container}>
        {/* Season Totals Section */}
        <View style={styles.section}>
        <Text style={styles.sectionTitle}>Season Totals (Calculated from Games)</Text>
        {playerSeasonStats.map(player => (
          <View key={player.id} style={styles.playerCard}>
            <View style={styles.playerInfo}>
              <Text style={styles.playerName}>{player.name}</Text>
              <Text style={styles.playerStats}>
                Time: {formatDuration(player.seasonTotalSeconds)} | Goals: {player.seasonGoals} | Games: {player.totalGames} | Hat Tricks: {player.hatTricks}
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
            <View key={game.id} style={styles.gameCard}>
              <View style={styles.gameHeader}>
                <View>
                  <Text style={styles.gameDate}>{formatDate(game.date)}</Text>
                  <Text style={styles.gameTime}>{formatTime(game.date)}</Text>
                </View>
                <View style={styles.gameActions}>
                  <TouchableOpacity
                    style={styles.smallEditButton}
                    onPress={() => handleEditGame(game)}
                  >
                    <Text style={styles.smallButtonText}>✎</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallDeleteButton}
                    onPress={() => handleDeleteGame(game.id)}
                  >
                    <Text style={styles.smallButtonText}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {game.playerStats
                .filter(ps => ps.secondsPlayed > 0 || ps.goalsScored > 0)
                .map(ps => (
                  <View key={ps.playerId} style={styles.gamePlayerRow}>
                    <Text style={styles.gamePlayerName}>{ps.playerName}</Text>
                    <Text style={styles.gamePlayerStats}>
                      {formatDuration(ps.secondsPlayed)} | {ps.goalsScored} ⚽
                    </Text>
                  </View>
                ))}
            </View>
          ))
        )}
      </View>

      {/* Edit Game Modal */}
      <Modal
        visible={editingGame !== null}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setEditingGame(null)}
      >
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalContentLarge}>
            <Text style={styles.modalTitle}>Edit Game Stats</Text>
            {editingGameStats.map(ps => (
              <View key={ps.playerId} style={styles.editRow}>
                <Text style={styles.editPlayerName}>{ps.playerName}</Text>
                <View style={styles.editInputs}>
                  <TextInput
                    style={styles.smallInput}
                    keyboardType="number-pad"
                    value={String(Math.floor(ps.secondsPlayed / 60))}
                    onChangeText={v => updateGamePlayerStat(ps.playerId, 'secondsPlayed', v)}
                    placeholder="Min"
                  />
                  <Text style={styles.editLabel}>min</Text>
                  <TextInput
                    style={styles.smallInput}
                    keyboardType="number-pad"
                    value={String(ps.goalsScored)}
                    onChangeText={v => updateGamePlayerStat(ps.playerId, 'goalsScored', v)}
                    placeholder="Goals"
                  />
                  <Text style={styles.editLabel}>⚽</Text>
                </View>
              </View>
            ))}
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => setEditingGame(null)}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton]}
                onPress={handleSaveGameStats}
              >
                <Text style={styles.confirmButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
      </ScrollView>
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
    padding: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
  },
  playerCard: {
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: 8,
    marginBottom: 10,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  playerInfo: {
    flex: 1,
  },
  playerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 4,
  },
  playerStats: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  gameCard: {
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: 8,
    marginBottom: 12,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  gameHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  gameActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallEditButton: {
    padding: 6,
    backgroundColor: colors.primary,
    borderRadius: 4,
  },
  smallDeleteButton: {
    padding: 6,
    backgroundColor: colors.error,
    borderRadius: 4,
  },
  smallButtonText: {
    color: colors.textLight,
    fontSize: 14,
    fontWeight: 'bold',
  },
  gameDate: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.primary,
  },
  gameTime: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  gamePlayerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  gamePlayerName: {
    fontSize: 14,
    color: colors.text,
    flex: 1,
  },
  gamePlayerStats: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: colors.background,
    borderRadius: 8,
    padding: 24,
    width: '80%',
    maxWidth: 400,
  },
  modalContentLarge: {
    backgroundColor: colors.background,
    borderRadius: 8,
    padding: 24,
    width: '90%',
    maxWidth: 500,
    maxHeight: '80%',
    marginVertical: '10%',
    marginHorizontal: '5%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
    color: colors.text,
  },
  label: {
    fontSize: 14,
    color: colors.text,
    marginBottom: 8,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 8,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 16,
  },
  modalButton: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  cancelButton: {
    backgroundColor: colors.backgroundGray,
  },
  confirmButton: {
    backgroundColor: colors.primary,
  },
  cancelButtonText: {
    color: colors.text,
    fontWeight: 'bold',
  },
  confirmButtonText: {
    color: colors.textLight,
    fontWeight: 'bold',
  },
  editRow: {
    marginBottom: 16,
    padding: 12,
    backgroundColor: colors.backgroundGray,
    borderRadius: 8,
  },
  editPlayerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 8,
  },
  editInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: 8,
    fontSize: 14,
    width: 60,
    textAlign: 'center',
  },
  editLabel: {
    fontSize: 14,
    color: colors.textSecondary,
  },
});
