import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { GameConfig } from '../../types';

export default function GameSetupScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { getTeam } = useTeams();
  const router = useRouter();
  const team = getTeam(teamId);

  const [step, setStep] = useState(1);
  const [subIntervalMinutes, setSubIntervalMinutes] = useState('4');
  const [fieldPlayerCount, setFieldPlayerCount] = useState('6');
  const [absentPlayerIds, setAbsentPlayerIds] = useState<string[]>([]);

  if (!team) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Team not found</Text>
      </View>
    );
  }

  const availablePlayers = team.players.filter(p => !absentPlayerIds.includes(p.id));

  function handleNext() {
    if (step === 1) {
      const minutes = parseInt(subIntervalMinutes);
      if (isNaN(minutes) || minutes <= 0) {
        Alert.alert('Invalid Input', 'Please enter a valid number of minutes');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      const count = parseInt(fieldPlayerCount);
      if (isNaN(count) || count <= 0) {
        Alert.alert('Invalid Input', 'Please enter a valid number of players');
        return;
      }
      setStep(3);
    } else if (step === 3) {
      startGame();
    }
  }

  function handleBack() {
    if (step > 1) {
      setStep(step - 1);
    }
  }

  function toggleAbsentPlayer(playerId: string) {
    setAbsentPlayerIds(prev =>
      prev.includes(playerId)
        ? prev.filter(id => id !== playerId)
        : [...prev, playerId]
    );
  }

  function startGame() {
    const config: GameConfig = {
      teamId,
      subIntervalMinutes: parseInt(subIntervalMinutes),
      fieldPlayerCount: parseInt(fieldPlayerCount),
      absentPlayerIds,
    };

    // Navigate to game screen with config as params
    router.push({
      pathname: `/game/${teamId}`,
      params: {
        config: JSON.stringify(config),
      },
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.progressContainer}>
        <Text style={styles.stepIndicator}>Step {step} of 3</Text>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
        {step === 1 && (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Minutes Between Substitutions</Text>
            <Text style={styles.stepDescription}>
              How many minutes should pass before the next substitution?
            </Text>
            <View style={styles.numberInputContainer}>
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(subIntervalMinutes) || 0;
                  if (current > 1) setSubIntervalMinutes(String(current - 1));
                }}
              >
                <Text style={styles.arrowText}>−</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.numberInput}
                keyboardType="number-pad"
                value={subIntervalMinutes}
                onChangeText={setSubIntervalMinutes}
                placeholder="4"
              />
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(subIntervalMinutes) || 0;
                  setSubIntervalMinutes(String(current + 1));
                }}
              >
                <Text style={styles.arrowText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Number of Players on Field</Text>
            <Text style={styles.stepDescription}>
              How many players should be on the field at a time?
            </Text>
            <Text style={styles.hint}>
              Available players: {availablePlayers.length}
            </Text>
            <View style={styles.numberInputContainer}>
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(fieldPlayerCount) || 0;
                  if (current > 1) setFieldPlayerCount(String(current - 1));
                }}
              >
                <Text style={styles.arrowText}>−</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.numberInput}
                keyboardType="number-pad"
                value={fieldPlayerCount}
                onChangeText={setFieldPlayerCount}
                placeholder="6"
              />
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(fieldPlayerCount) || 0;
                  setFieldPlayerCount(String(current + 1));
                }}
              >
                <Text style={styles.arrowText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Mark Absent Players</Text>
            <Text style={styles.stepDescription}>
              Select any players who won't be playing today
            </Text>
            <View style={styles.playerList}>
              {team.players.map(player => {
                const isAbsent = absentPlayerIds.includes(player.id);
                return (
                  <TouchableOpacity
                    key={player.id}
                    style={[
                      styles.playerCheckbox,
                      isAbsent && styles.playerCheckboxSelected,
                    ]}
                    onPress={() => toggleAbsentPlayer(player.id)}
                  >
                    <View style={styles.checkbox}>
                      {isAbsent && <Text style={styles.checkmark}>✓</Text>}
                    </View>
                    <Text style={styles.playerCheckboxText}>{player.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.buttonContainer}>
        {step > 1 && (
          <TouchableOpacity style={styles.backButton} onPress={handleBack}>
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.nextButton, step === 1 && styles.nextButtonFull]}
          onPress={handleNext}
        >
          <Text style={styles.nextButtonText}>
            {step === 3 ? 'Start Game →' : 'Next →'}
          </Text>
        </TouchableOpacity>
      </View>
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
  progressContainer: {
    padding: 16,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  stepIndicator: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.primary,
    textAlign: 'center',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 24,
  },
  stepContent: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
  },
  stepDescription: {
    fontSize: 16,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  hint: {
    fontSize: 14,
    color: colors.info,
    marginBottom: 12,
  },
  numberInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  numberInput: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 8,
    padding: 16,
    fontSize: 32,
    textAlign: 'center',
    backgroundColor: colors.card,
    fontWeight: 'bold',
  },
  arrowButton: {
    backgroundColor: colors.primary,
    width: 60,
    height: 60,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    color: colors.textLight,
    fontSize: 32,
    fontWeight: 'bold',
  },
  playerList: {
    marginTop: 8,
  },
  playerCheckbox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    marginBottom: 10,
    backgroundColor: colors.card,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border,
  },
  playerCheckboxSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.field,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 4,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  playerCheckboxText: {
    fontSize: 16,
    color: colors.text,
    flex: 1,
  },
  buttonContainer: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  backButton: {
    flex: 1,
    padding: 16,
    borderRadius: 8,
    backgroundColor: colors.backgroundGray,
    alignItems: 'center',
  },
  backButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
  },
  nextButton: {
    flex: 2,
    padding: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  nextButtonFull: {
    flex: 1,
  },
  nextButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textLight,
  },
});
