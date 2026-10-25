import React, { useState, useRef } from 'react';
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
import { useRouter } from 'expo-router';
import { useTeams } from '../contexts/TeamContext';
import { colors } from '../constants/colors';
import { radius, shadow, type } from '../constants/theme';
import { Team } from '../types';

export default function HomeScreen() {
  const { teams, loading, createTeam, deleteTeam } = useTeams();
  const router = useRouter();
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const teamNameInputRef = useRef<TextInput>(null);

  async function handleCreateTeam() {
    if (!newTeamName.trim()) {
      Alert.alert('Error', 'Please enter a team name');
      return;
    }

    try {
      const team = await createTeam(newTeamName.trim());
      setNewTeamName('');
      setIsCreateModalVisible(false);
      router.push(`/team/${team.id}?addPlayers=1`);
    } catch (error) {
      Alert.alert('Error', 'Failed to create team');
    }
  }

  function handleDeleteTeam(team: Team) {
    Alert.alert(
      'Delete Team',
      `Are you sure you want to delete "${team.name}"? This will remove all players and cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteTeam(team.id);
            } catch (error) {
              Alert.alert('Error', 'Failed to delete team');
            }
          },
        },
      ]
    );
  }

  function renderTeamCard(team: Team) {
    const lastModified = new Date(team.lastModified);
    const daysAgo = Math.floor((Date.now() - team.lastModified) / (1000 * 60 * 60 * 24));
    const lastModifiedText = daysAgo === 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;
    const initials = team.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(word => word[0].toUpperCase())
      .join('');

    return (
      <TouchableOpacity
        style={styles.teamCard}
        onPress={() => router.push(`/team/${team.id}`)}
        onLongPress={() => handleDeleteTeam(team)}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.teamCardContent}>
          <Text style={styles.teamName} numberOfLines={1}>{team.name}</Text>
          <Text style={styles.teamInfo}>
            {team.players.length} {team.players.length === 1 ? 'player' : 'players'} · updated {lastModifiedText}
          </Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>
    );
  }

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.createButton}
        onPress={() => setIsCreateModalVisible(true)}
      >
        <Text style={styles.createButtonText}>＋  New Team</Text>
      </TouchableOpacity>

      {teams.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No teams yet</Text>
          <Text style={styles.emptySubtext}>Tap "New Team" to get started</Text>
        </View>
      ) : (
        <FlatList
          data={teams}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => renderTeamCard(item)}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={<Text style={styles.sectionTitle}>Your Teams</Text>}
          ListFooterComponent={<Text style={styles.footerHint}>Long-press a team to delete it</Text>}
        />
      )}

      <Modal
        visible={isCreateModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsCreateModalVisible(false)}
        // autoFocus is unreliable inside an Android Modal; focus once it's shown
        onShow={() => setTimeout(() => teamNameInputRef.current?.focus(), 100)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Create New Team</Text>
            <TextInput
              ref={teamNameInputRef}
              style={styles.input}
              placeholder="Team name"
              placeholderTextColor={colors.textMuted}
              value={newTeamName}
              onChangeText={setNewTeamName}
              onSubmitEditing={handleCreateTeam}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setNewTeamName('');
                  setIsCreateModalVisible(false);
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton]}
                onPress={handleCreateTeam}
              >
                <Text style={styles.confirmButtonText}>Create</Text>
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
  loadingText: {
    fontSize: 16,
    color: colors.textSecondary,
  },
  createButton: {
    backgroundColor: colors.primary,
    paddingVertical: 15,
    margin: 16,
    marginBottom: 8,
    borderRadius: radius.md,
    alignItems: 'center',
    ...shadow.raised,
  },
  createButtonText: {
    ...type.button,
    color: colors.textLight,
  },
  listContent: {
    padding: 16,
    paddingTop: 12,
  },
  sectionTitle: {
    ...type.overline,
    marginBottom: 10,
    marginLeft: 4,
  },
  teamCard: {
    backgroundColor: colors.card,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadow.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.primary,
  },
  teamCardContent: {
    flex: 1,
  },
  teamName: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 3,
  },
  teamInfo: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  chevron: {
    fontSize: 26,
    color: colors.textMuted,
    marginLeft: 8,
  },
  footerHint: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyText: {
    ...type.title,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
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
