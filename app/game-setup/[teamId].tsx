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
import { radius, shadow, type } from '../../constants/theme';
import { GameConfig } from '../../types';
import { FormationPicker } from '../../components/FormationPicker';
import { defaultFormation, formationSize } from '../../utils/formation';

export default function GameSetupScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { getTeam, updateTeam } = useTeams();
  const router = useRouter();
  const team = getTeam(teamId);

  // Each team starts from the choices made for its last game
  const defaults = team?.lastGameSetup;
  const [step, setStep] = useState(1);
  const [subIntervalMinutes, setSubIntervalMinutes] = useState(String(defaults?.subIntervalMinutes ?? 4));
  const [fieldPlayerCount, setFieldPlayerCount] = useState(String(defaults?.fieldPlayerCount ?? 6));
  const [hasGoalie, setHasGoalie] = useState(defaults?.hasGoalie ?? false);
  const [goalieEverySubs, setGoalieEverySubs] = useState(defaults?.goalieEverySubs ?? 2);
  const [formation, setFormation] = useState<number[] | undefined>(defaults?.formation);
  const [absentPlayerIds, setAbsentPlayerIds] = useState<string[]>([]);

  if (!team) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Team not found</Text>
      </View>
    );
  }

  const availablePlayers = team.players.filter(p => !absentPlayerIds.includes(p.id));
  const outfieldCount = Math.max(0, (parseInt(fieldPlayerCount) || 0) - (hasGoalie ? 1 : 0));

  // Keep a chosen formation sized to the outfield when the count or goalie changes
  function resizeFormation(count: number, goalie: boolean) {
    if (formation) setFormation(defaultFormation(Math.max(0, count - (goalie ? 1 : 0))));
  }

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
      if (formation && formationSize(formation) !== outfieldCount) {
        Alert.alert(
          'Check Formation',
          `The formation has ${formationSize(formation)} players but there are ${outfieldCount} outfield spots.`
        );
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
      hasGoalie,
      goalieEverySubs,
      formation,
    };

    if (team) {
      const { subIntervalMinutes: minutes, fieldPlayerCount: count } = config;
      updateTeam({
        ...team,
        lastGameSetup: { subIntervalMinutes: minutes, fieldPlayerCount: count, hasGoalie, goalieEverySubs, formation },
      }).catch(err => console.error('Failed to save game setup defaults:', err));
    }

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
        <View style={styles.progressTrack}>
          {[1, 2, 3].map(n => (
            <View key={n} style={[styles.progressSegment, n <= step && styles.progressSegmentDone]} />
          ))}
        </View>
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
              How many players should be on the field at a time, counting the goalie?
            </Text>
            <Text style={styles.hint}>
              Available players: {availablePlayers.length}
            </Text>
            <View style={styles.numberInputContainer}>
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(fieldPlayerCount) || 0;
                  if (current > 1) {
                    setFieldPlayerCount(String(current - 1));
                    resizeFormation(current - 1, hasGoalie);
                  }
                }}
              >
                <Text style={styles.arrowText}>−</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.numberInput}
                keyboardType="number-pad"
                value={fieldPlayerCount}
                onChangeText={v => {
                  setFieldPlayerCount(v);
                  resizeFormation(parseInt(v) || 0, hasGoalie);
                }}
                placeholder="6"
              />
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(fieldPlayerCount) || 0;
                  setFieldPlayerCount(String(current + 1));
                  resizeFormation(current + 1, hasGoalie);
                }}
              >
                <Text style={styles.arrowText}>+</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.optionRow, hasGoalie && styles.optionRowSelected]}
              onPress={() => {
                setHasGoalie(!hasGoalie);
                resizeFormation(parseInt(fieldPlayerCount) || 0, !hasGoalie);
              }}
            >
              <View style={[styles.checkbox, hasGoalie && styles.checkboxChecked]}>
                {hasGoalie && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>🥅 Use a goalie</Text>
                <Text style={styles.optionHint}>
                  {hasGoalie
                    ? `${outfieldCount} outfield + goalie. Goalie rotates fairly by goalie time.`
                    : 'No goalie; everyone plays the field.'}
                </Text>
              </View>
            </TouchableOpacity>

            {hasGoalie && (
              <View style={styles.goalieEveryRow}>
                <Text style={styles.goalieEveryLabel}>Change goalie every</Text>
                <TouchableOpacity
                  style={styles.smallStepButton}
                  onPress={() => setGoalieEverySubs(Math.max(1, goalieEverySubs - 1))}
                >
                  <Text style={styles.smallStepText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.goalieEveryValue}>{goalieEverySubs}</Text>
                <TouchableOpacity
                  style={styles.smallStepButton}
                  onPress={() => setGoalieEverySubs(goalieEverySubs + 1)}
                >
                  <Text style={styles.smallStepText}>+</Text>
                </TouchableOpacity>
                <Text style={styles.goalieEveryLabel}>{goalieEverySubs === 1 ? 'sub' : 'subs'}</Text>
              </View>
            )}

            <Text style={styles.layoutTitle}>Field layout</Text>
            <FormationPicker
              outfieldCount={outfieldCount}
              formation={formation}
              onChange={setFormation}
            />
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
                    <View style={[styles.checkbox, isAbsent && styles.checkboxChecked]}>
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
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.nextButton, step === 1 && styles.nextButtonFull]}
          onPress={handleNext}
        >
          <Text style={styles.nextButtonText}>
            {step === 3 ? 'Start Game' : 'Next'}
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
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  progressSegmentDone: {
    backgroundColor: colors.primary,
  },
  stepIndicator: {
    ...type.overline,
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
    ...type.screenTitle,
    marginBottom: 8,
  },
  stepDescription: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  hint: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    marginBottom: 12,
  },
  numberInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  numberInput: {
    flex: 1,
    minWidth: 0,
    height: 64,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    fontSize: 32,
    textAlign: 'center',
    backgroundColor: colors.card,
    color: colors.text,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    ...shadow.card,
  },
  arrowButton: {
    backgroundColor: colors.primaryTint,
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    color: colors.primary,
    fontSize: 30,
    fontWeight: '500',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 24,
    padding: 14,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionRowSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.field,
  },
  optionTextGroup: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  optionHint: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  goalieEveryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  goalieEveryLabel: {
    fontSize: 15,
    color: colors.text,
  },
  goalieEveryValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
    minWidth: 24,
    textAlign: 'center',
  },
  smallStepButton: {
    backgroundColor: colors.primaryTint,
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallStepText: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: '600',
  },
  layoutTitle: {
    ...type.overline,
    marginTop: 28,
    marginBottom: 10,
  },
  playerList: {
    marginTop: 8,
  },
  playerCheckbox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    marginBottom: 8,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  playerCheckboxSelected: {
    borderColor: colors.error,
    backgroundColor: colors.errorTint,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 7,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkmark: {
    color: colors.textLight,
    fontSize: 14,
    fontWeight: '700',
  },
  playerCheckboxText: {
    fontSize: 16,
    color: colors.text,
    flex: 1,
  },
  buttonContainer: {
    flexDirection: 'row',
    padding: 16,
    gap: 10,
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  backButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  backButtonText: {
    ...type.button,
    color: colors.text,
  },
  nextButton: {
    flex: 2,
    paddingVertical: 15,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    ...shadow.raised,
  },
  nextButtonFull: {
    flex: 1,
  },
  nextButtonText: {
    ...type.button,
    color: colors.textLight,
  },
});
