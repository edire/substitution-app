import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Alert,
  Modal,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { formatDuration } from '../../utils/time';
import { Player } from '../../types';

export default function TeamScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { getTeam, addPlayer, removePlayer } = useTeams();
  const router = useRouter();
  const [isAddPlayerModalVisible, setIsAddPlayerModalVisible] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');

  const team = getTeam(teamId);

  if (!team) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Team not found</Text>
      </View>
    );
  }

  async function handleAddPlayer() {
    if (!newPlayerName.trim()) {
      Alert.alert('Error', 'Please enter a player name');
      return;
    }

    try {
      await addPlayer(teamId, newPlayerName.trim());
      setNewPlayerName('');
      setIsAddPlayerModalVisible(false);
    } catch (error) {
      Alert.alert('Error', 'Failed to add player');
    }
  }

  function handleRemovePlayer(player: Player) {
    Alert.alert(
      'Remove Player',
      `Are you sure you want to remove ${player.name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removePlayer(teamId, player.id);
            } catch (error) {
              Alert.alert('Error', 'Failed to remove player');
            }
          },
        },
      ]
    );
  }

  function handleStartGame() {
    if (!team) return;
    if (team.players.length < 2) {
      Alert.alert('Not Enough Players', 'You need at least 2 players to start a game');
      return;
    }
    router.push(`/game-setup/${teamId}`);
  }

  function renderPlayerCard(player: Player) {
    // Calculate season totals from game history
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

    return (
      <View style={styles.playerCard}>
        <View style={styles.playerInfo}>
          <Text style={styles.playerName}>{player.name}</Text>
          <Text style={styles.playerTime}>
            Season: {formatDuration(seasonTotalSeconds)} | Goals: {seasonGoals}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.removeButton}
          onPress={() => handleRemovePlayer(player)}
        >
          <Text style={styles.removeButtonText}>✕</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[styles.startButton, team.players.length < 2 && styles.startButtonDisabled]}
        onPress={handleStartGame}
        disabled={team.players.length < 2}
      >
        <Text style={styles.startButtonText}>▶ Start Game</Text>
      </TouchableOpacity>

      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={styles.addPlayerButton}
          onPress={() => setIsAddPlayerModalVisible(true)}
        >
          <Text style={styles.addPlayerButtonText}>+ Add Player</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.statsButton}
          onPress={() => router.push(`/stats/${teamId}`)}
        >
          <Text style={styles.statsButtonText}>📊 Stats</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.playersSection}>
        <Text style={styles.sectionTitle}>
          Players ({team.players.length})
        </Text>
        {team.players.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No players yet</Text>
            <Text style={styles.emptySubtext}>Add players to get started</Text>
          </View>
        ) : (
          <FlatList
            data={team.players}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => renderPlayerCard(item)}
            contentContainerStyle={styles.listContent}
          />
        )}
      </View>

      <Modal
        visible={isAddPlayerModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsAddPlayerModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Player</Text>
            <TextInput
              style={styles.input}
              placeholder="Player name"
              value={newPlayerName}
              onChangeText={setNewPlayerName}
              autoFocus={true}
              onSubmitEditing={handleAddPlayer}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setNewPlayerName('');
                  setIsAddPlayerModalVisible(false);
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton]}
                onPress={handleAddPlayer}
              >
                <Text style={styles.confirmButtonText}>Add</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
  startButton: {
    backgroundColor: colors.primary,
    padding: 16,
    margin: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  startButtonDisabled: {
    backgroundColor: colors.textSecondary,
  },
  startButtonText: {
    color: colors.textLight,
    fontSize: 18,
    fontWeight: 'bold',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 16,
  },
  addPlayerButton: {
    flex: 1,
    backgroundColor: colors.info,
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  addPlayerButtonText: {
    color: colors.textLight,
    fontSize: 16,
    fontWeight: 'bold',
  },
  statsButton: {
    flex: 1,
    backgroundColor: colors.primary,
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  statsButtonText: {
    color: colors.textLight,
    fontSize: 16,
    fontWeight: 'bold',
  },
  playersSection: {
    flex: 1,
    marginTop: 16,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
  },
  listContent: {
    paddingBottom: 16,
  },
  playerCard: {
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: 8,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  playerTime: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  removeButton: {
    padding: 8,
  },
  removeButtonText: {
    fontSize: 20,
    color: colors.error,
  },
  emptyContainer: {
    padding: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  emptySubtext: {
    fontSize: 14,
    color: colors.textSecondary,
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
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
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
});
