import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Modal,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { radius, shadow, type } from '../../constants/theme';
import { formatDuration } from '../../utils/time';
import { GameRecord, Player } from '../../types';
import { GameCard, getContinuableGameId } from '../../components/GameCard';
import { EditGameStatsModal } from '../../components/EditGameStatsModal';

const RECENT_GAMES_SHOWN = 3;

export default function TeamScreen() {
  const { teamId, addPlayers } = useLocalSearchParams<{ teamId: string; addPlayers?: string }>();
  const { getTeam, addPlayer, removePlayer, setPlayerNoGoalie } = useTeams();
  const router = useRouter();
  // A newly created team arrives with addPlayers=1 so roster entry starts right away
  const [isAddPlayerModalVisible, setIsAddPlayerModalVisible] = useState(addPlayers === '1');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [addedThisSession, setAddedThisSession] = useState<string[]>([]);
  const playerNameInputRef = useRef<TextInput>(null);
  const [editingGame, setEditingGame] = useState<GameRecord | null>(null);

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
      const name = newPlayerName.trim();
      await addPlayer(teamId, name);
      // Stay open for the next player until the user taps Done
      setNewPlayerName('');
      setAddedThisSession(prev => [...prev, name]);
      playerNameInputRef.current?.focus();
    } catch (error) {
      Alert.alert('Error', 'Failed to add player');
    }
  }

  function openAddPlayerModal() {
    setAddedThisSession([]);
    setIsAddPlayerModalVisible(true);
  }

  function closeAddPlayerModal() {
    setNewPlayerName('');
    setAddedThisSession([]);
    setIsAddPlayerModalVisible(false);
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

  function renderPlayerCard(player: Player) {
    if (!team) return null;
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

    return (
      <View key={player.id} style={styles.playerCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{player.name.trim()[0]?.toUpperCase() ?? '?'}</Text>
        </View>
        <View style={styles.playerInfo}>
          <Text style={styles.playerName} numberOfLines={1}>{player.name}</Text>
          <Text style={styles.playerTime}>
            {formatDuration(seasonTotalSeconds)} played
            {seasonGoalieSeconds > 0 && ` · 🥅 ${formatDuration(seasonGoalieSeconds)}`}
          </Text>
          <Text style={styles.playerStatsLine}>
            ⚽ {seasonGoals}   👟 {seasonAssists}   🧤 {seasonSaves}
          </Text>
        </View>
        {usesGoalie && (
          <TouchableOpacity
            style={[styles.goalieToggle, player.noGoalie && styles.goalieToggleOff]}
            onPress={() =>
              setPlayerNoGoalie(teamId, player.id, !player.noGoalie).catch(() =>
                Alert.alert('Error', 'Failed to update player')
              )
            }
          >
            <Text style={[styles.goalieToggleText, player.noGoalie && styles.goalieToggleTextOff]}>
              {player.noGoalie ? 'No GK' : '🥅 GK'}
            </Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.removeButton}
          onPress={() => handleRemovePlayer(player)}
        >
          <Text style={styles.removeButtonText}>✕</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // The goalie-eligible toggle only matters for teams that play with a goalie
  const usesGoalie = !!team.lastGameSetup?.hasGoalie;

  const recentGames = [...team.gameHistory]
    .sort((a, b) => b.date - a.date)
    .slice(0, RECENT_GAMES_SHOWN);
  const continuableGameId = getContinuableGameId(team.gameHistory);

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: team.name }} />
      <TouchableOpacity
        style={[styles.startButton, team.players.length < 2 && styles.startButtonDisabled]}
        onPress={handleStartGame}
        disabled={team.players.length < 2}
      >
        <Text style={styles.startButtonText}>▶  Start Game</Text>
      </TouchableOpacity>

      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={styles.addPlayerButton}
          onPress={openAddPlayerModal}
        >
          <Text style={styles.addPlayerButtonText}>＋  Add Player</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.statsButton}
          onPress={() => router.push(`/stats/${teamId}`)}
        >
          <Text style={styles.statsButtonText}>Season Stats</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.listContent}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Players · {team.players.length}
          </Text>
          {team.players.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No players yet</Text>
              <Text style={styles.emptySubtext}>Add players to get started</Text>
            </View>
          ) : (
            team.players.map(renderPlayerCard)
          )}
        </View>

        {recentGames.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Games</Text>
              {team.gameHistory.length > RECENT_GAMES_SHOWN && (
                <TouchableOpacity onPress={() => router.push(`/stats/${teamId}`)}>
                  <Text style={styles.seeAllText}>See all ›</Text>
                </TouchableOpacity>
              )}
            </View>
            {recentGames.map(game => (
              <GameCard
                key={game.id}
                game={game}
                canContinue={game.id === continuableGameId}
                onContinue={() => handleContinueGame(game)}
                onEdit={() => setEditingGame(game)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      <EditGameStatsModal
        teamId={teamId}
        game={editingGame}
        onClose={() => setEditingGame(null)}
      />

      <Modal
        visible={isAddPlayerModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={closeAddPlayerModal}
        // autoFocus is unreliable inside an Android Modal; focus once it's shown
        onShow={() => setTimeout(() => playerNameInputRef.current?.focus(), 100)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Player</Text>
            <TextInput
              ref={playerNameInputRef}
              style={styles.input}
              placeholder="Player name"
              placeholderTextColor={colors.textMuted}
              value={newPlayerName}
              onChangeText={setNewPlayerName}
              onSubmitEditing={handleAddPlayer}
              blurOnSubmit={false}
              returnKeyType="next"
              autoCapitalize="words"
            />
            {addedThisSession.length > 0 && (
              <Text style={styles.addedText}>Added: {addedThisSession.join(', ')}</Text>
            )}
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={closeAddPlayerModal}
              >
                <Text style={styles.cancelButtonText}>
                  {addedThisSession.length > 0 ? 'Done' : 'Cancel'}
                </Text>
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
  addedText: {
    fontSize: 13,
    color: colors.primary,
    fontWeight: '600',
    marginTop: -8,
    marginBottom: 16,
  },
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
    paddingVertical: 16,
    margin: 16,
    marginBottom: 10,
    borderRadius: radius.md,
    alignItems: 'center',
    ...shadow.raised,
  },
  startButtonDisabled: {
    backgroundColor: colors.textMuted,
    shadowOpacity: 0,
    elevation: 0,
  },
  startButtonText: {
    ...type.button,
    fontSize: 17,
    color: colors.textLight,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 16,
  },
  addPlayerButton: {
    flex: 1,
    backgroundColor: colors.primaryTint,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  addPlayerButtonText: {
    ...type.button,
    fontSize: 15,
    color: colors.primary,
  },
  statsButton: {
    flex: 1,
    backgroundColor: colors.card,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statsButtonText: {
    ...type.button,
    fontSize: 15,
    color: colors.text,
  },
  section: {
    marginTop: 22,
    paddingHorizontal: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  seeAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionTitle: {
    ...type.overline,
    marginBottom: 10,
    marginLeft: 4,
  },
  listContent: {
    paddingBottom: 24,
  },
  playerCard: {
    backgroundColor: colors.card,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadow.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  playerInfo: {
    flex: 1,
  },
  playerName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 2,
  },
  playerTime: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  playerStatsLine: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  goalieToggle: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.goalie,
    borderWidth: 1,
    borderColor: colors.goalieAccent,
    marginRight: 4,
  },
  goalieToggleOff: {
    backgroundColor: colors.backgroundGray,
    borderColor: colors.border,
  },
  goalieToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  goalieToggleTextOff: {
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  removeButton: {
    padding: 8,
  },
  removeButtonText: {
    fontSize: 16,
    color: colors.textMuted,
  },
  emptyContainer: {
    padding: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  emptySubtext: {
    fontSize: 14,
    color: colors.textMuted,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: colors.background,
    borderRadius: radius.xl,
    padding: 24,
    width: '86%',
    maxWidth: 400,
    ...shadow.modal,
  },
  modalTitle: {
    ...type.title,
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundGray,
    borderRadius: radius.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalButton: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: radius.md,
  },
  cancelButton: {
    backgroundColor: colors.backgroundGray,
  },
  confirmButton: {
    backgroundColor: colors.primary,
  },
  cancelButtonText: {
    ...type.button,
    fontSize: 15,
    color: colors.text,
  },
  confirmButtonText: {
    ...type.button,
    fontSize: 15,
    color: colors.textLight,
  },
});
