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
import { useTeams } from '../contexts/TeamContext';
import { colors } from '../constants/colors';
import { radius, shadow, type } from '../constants/theme';
import { GameRecord, PlayerGameStats } from '../types';

type EditableField = 'secondsPlayed' | 'goalsScored' | 'assists' | 'saves';

const FIELDS: { key: EditableField; label: string }[] = [
  { key: 'secondsPlayed', label: 'Min' },
  { key: 'goalsScored', label: '⚽' },
  { key: 'assists', label: '👟' },
  { key: 'saves', label: '🧤' },
];

interface EditGameStatsModalProps {
  teamId: string;
  game: GameRecord | null;           // Modal is visible while a game is set
  onClose: () => void;
}

export function EditGameStatsModal({ teamId, game, onClose }: EditGameStatsModalProps) {
  const { updateGameRecord } = useTeams();
  const [stats, setStats] = useState<PlayerGameStats[]>([]);

  useEffect(() => {
    if (game) setStats([...game.playerStats]);
  }, [game]);

  function updateStat(playerId: string, field: EditableField, value: string) {
    const parsed = parseInt(value) || 0;
    setStats(prev =>
      prev.map(ps =>
        ps.playerId === playerId
          ? { ...ps, [field]: field === 'secondsPlayed' ? parsed * 60 : parsed } // minutes -> seconds
          : ps
      )
    );
  }

  function displayValue(ps: PlayerGameStats, field: EditableField): string {
    return String(field === 'secondsPlayed' ? Math.floor(ps.secondsPlayed / 60) : ps[field]);
  }

  async function handleSave() {
    if (!game) return;
    try {
      await updateGameRecord(teamId, game.id, stats);
      onClose();
    } catch (error) {
      Alert.alert('Error', 'Failed to update game stats');
    }
  }

  return (
    <Modal visible={game !== null} transparent={true} animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Edit Game Stats</Text>
          <View style={styles.headerRow}>
            <Text style={[styles.headerLabel, styles.nameColumn]}>Player</Text>
            {FIELDS.map(f => (
              <Text key={f.key} style={[styles.headerLabel, styles.fieldColumn]}>{f.label}</Text>
            ))}
          </View>
          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {stats.map(ps => (
              <View key={ps.playerId} style={styles.row}>
                <Text style={[styles.playerName, styles.nameColumn]} numberOfLines={1}>
                  {ps.playerName}
                </Text>
                {FIELDS.map(f => (
                  <TextInput
                    key={f.key}
                    style={[styles.input, styles.fieldColumn]}
                    keyboardType="number-pad"
                    selectTextOnFocus={true}
                    value={displayValue(ps, f.key)}
                    onChangeText={v => updateStat(ps.playerId, f.key, v)}
                  />
                ))}
              </View>
            ))}
          </ScrollView>
          <View style={styles.buttons}>
            <TouchableOpacity style={[styles.button, styles.cancelButton]} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, styles.saveButton]} onPress={handleSave}>
              <Text style={styles.saveText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.xl,
    ...shadow.modal,
    padding: 22,
    width: '92%',
    maxWidth: 500,
    maxHeight: '85%',
  },
  title: {
    ...type.title,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
  },
  nameColumn: {
    flex: 1,
    textAlign: 'left',
  },
  fieldColumn: {
    width: 46,
  },
  list: {
    flexGrow: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  playerName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 7,
    fontSize: 15,
    textAlign: 'center',
    color: colors.text,
    backgroundColor: colors.backgroundGray,
  },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 16,
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: radius.md,
  },
  cancelButton: {
    backgroundColor: colors.backgroundGray,
  },
  saveButton: {
    backgroundColor: colors.primary,
  },
  cancelText: {
    ...type.button,
    fontSize: 15,
    color: colors.text,
  },
  saveText: {
    ...type.button,
    fontSize: 15,
    color: colors.textLight,
  },
});
