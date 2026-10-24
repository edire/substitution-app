import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  AppState,
} from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { formatTime, formatDetailedDuration } from '../../utils/time';
import { playBeepSound } from '../../utils/audio';
import {
  initializeGamePositions,
  calculateNextSub,
  executeSubstitution,
  manualMovePlayer,
  resetCurrentGameTimes,
} from '../../services/substitution';
import { Player, GameConfig, PlayerGameStats } from '../../types';

export default function GameScreen() {
  const { teamId, config: configParam } = useLocalSearchParams<{
    teamId: string;
    config: string;
  }>();
  const { getTeam, upsertGameRecord } = useTeams();
  const router = useRouter();
  const team = getTeam(teamId);

  // Parse config
  const config: GameConfig = configParam ? JSON.parse(configParam) : null;

  // Game state
  const [fieldPlayers, setFieldPlayers] = useState<Player[]>([]);
  const [benchPlayers, setBenchPlayers] = useState<Player[]>([]);
  const [nextSubIn, setNextSubIn] = useState<Player[]>([]);
  const [nextSubOut, setNextSubOut] = useState<Player[]>([]);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [hasTimerExpired, setHasTimerExpired] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [playersWhoLeft, setPlayersWhoLeft] = useState<string[]>([]);

  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  // Wall-clock anchor so we can compute elapsed time correctly even when
  // JS timers get throttled/paused (app backgrounded, screen off, Doze).
  const lastTickAtRef = useRef<number>(Date.now());
  const keepAwakeTag = 'game-timer';

  // Stable game-record identity for continuous in-progress persistence.
  const gameIdRef = useRef<string>(Crypto.randomUUID());
  const gameStartedAtRef = useRef<number>(Date.now());
  // Throttle state: save at most once every SAVE_MIN_INTERVAL_MS, with a
  // trailing save for any changes that arrived during the cooldown window.
  const lastSaveAtRef = useRef<number>(0);
  const pendingSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const latestStatsRef = useRef<PlayerGameStats[]>([]);

  // Get absent players for display
  const absentPlayers = team?.players.filter(
    p => config?.absentPlayerIds.includes(p.id) && !benchPlayers.some(bp => bp.id === p.id) && !fieldPlayers.some(fp => fp.id === p.id)
  ) || [];

  // Initialize game on mount
  useEffect(() => {
    if (!team || !config) return;

    // Get available players (not absent)
    const availablePlayers = team.players.filter(
      p => !config.absentPlayerIds.includes(p.id)
    );

    // Reset current game times
    const resetPlayers = resetCurrentGameTimes(availablePlayers);

    // Initialize positions
    const { fieldPlayers: initialField, benchPlayers: initialBench } =
      initializeGamePositions(resetPlayers, config.fieldPlayerCount);

    setFieldPlayers(initialField);
    setBenchPlayers(initialBench);

    // Calculate initial next sub
    const { nextSubIn: initialSubIn, nextSubOut: initialSubOut } =
      calculateNextSub(initialField, initialBench, config.fieldPlayerCount);
    setNextSubIn(initialSubIn);
    setNextSubOut(initialSubOut);

    // Set initial timer
    setTimerSeconds(config.subIntervalMinutes * 60);

    // Cleanup on unmount
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      deactivateKeepAwake(keepAwakeTag);
    };
  }, []);

  // Unified tick: uses wall-clock delta so we stay accurate across backgrounding,
  // screen-off, and throttled JS timers. An AppState listener fires an extra tick
  // when the app returns to foreground so the UI catches up instantly.
  useEffect(() => {
    if (!isTimerRunning) {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      deactivateKeepAwake(keepAwakeTag);
      return;
    }

    lastTickAtRef.current = Date.now();
    activateKeepAwakeAsync(keepAwakeTag);

    const tick = () => {
      const now = Date.now();
      const elapsedSec = Math.floor((now - lastTickAtRef.current) / 1000);
      if (elapsedSec <= 0) return;
      lastTickAtRef.current += elapsedSec * 1000;

      setTimerSeconds(prev => {
        const next = prev - elapsedSec;
        // Beep and flip to expired state exactly once when crossing zero.
        if (prev > 0 && next <= 0) {
          setHasTimerExpired(true);
          playBeepSound();
        }
        return next;
      });

      setFieldPlayers(prev =>
        prev.map(p => ({
          ...p,
          currentGameSeconds: p.currentGameSeconds + elapsedSec,
        }))
      );
    };

    timerIntervalRef.current = setInterval(tick, 1000);
    const appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
    });

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      appStateSub.remove();
      deactivateKeepAwake(keepAwakeTag);
    };
  }, [isTimerRunning]);

  // Recalculate next sub when field/bench changes
  useEffect(() => {
    if (fieldPlayers.length > 0 || benchPlayers.length > 0) {
      // Filter out players who left the game from substitution calculations
      const activeFieldPlayers = fieldPlayers.filter(p => !playersWhoLeft.includes(p.id));
      const activeBenchPlayers = benchPlayers.filter(p => !playersWhoLeft.includes(p.id));

      const { nextSubIn: newSubIn, nextSubOut: newSubOut } = calculateNextSub(
        activeFieldPlayers,
        activeBenchPlayers,
        config?.fieldPlayerCount || 7
      );
      setNextSubIn(newSubIn);
      setNextSubOut(newSubOut);
    }
  }, [fieldPlayers, benchPlayers, playersWhoLeft]);

  // Continuously persist the in-progress game so stats survive app close/crash
  // without needing to hit End Game. Writes are throttled to once per 5s, with
  // an immediate flush when the app backgrounds or the screen unmounts.
  const SAVE_MIN_INTERVAL_MS = 5000;
  useEffect(() => {
    if (!hasStarted) return;

    const allPlayers = [...fieldPlayers, ...benchPlayers];
    const stats: PlayerGameStats[] = allPlayers.map(p => ({
      playerId: p.id,
      playerName: p.name,
      secondsPlayed: p.currentGameSeconds || 0,
      goalsScored: p.currentGameGoals || 0,
    }));
    latestStatsRef.current = stats;

    const doSave = () => {
      pendingSaveTimeoutRef.current = null;
      lastSaveAtRef.current = Date.now();
      upsertGameRecord(
        teamId,
        gameIdRef.current,
        gameStartedAtRef.current,
        latestStatsRef.current
      ).catch(err => console.error('Failed to persist in-progress game:', err));
    };

    const since = Date.now() - lastSaveAtRef.current;
    if (pendingSaveTimeoutRef.current) clearTimeout(pendingSaveTimeoutRef.current);
    if (since >= SAVE_MIN_INTERVAL_MS) {
      doSave();
    } else {
      pendingSaveTimeoutRef.current = setTimeout(doSave, SAVE_MIN_INTERVAL_MS - since);
    }
  }, [fieldPlayers, benchPlayers, playersWhoLeft, hasStarted]);

  // Flush pending save immediately on background / unmount so partial state
  // isn't left unwritten when the OS kills the app.
  useEffect(() => {
    const flush = () => {
      if (pendingSaveTimeoutRef.current) {
        clearTimeout(pendingSaveTimeoutRef.current);
        pendingSaveTimeoutRef.current = null;
      }
      if (!hasStarted || latestStatsRef.current.length === 0) return;
      lastSaveAtRef.current = Date.now();
      upsertGameRecord(
        teamId,
        gameIdRef.current,
        gameStartedAtRef.current,
        latestStatsRef.current
      ).catch(err => console.error('Failed to flush in-progress game:', err));
    };

    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, [hasStarted, teamId, upsertGameRecord]);

  function handleStartStop() {
    if (isTimerRunning) {
      // Stop the timer
      setIsTimerRunning(false);
    } else {
      // Start or resume the timer
      setIsTimerRunning(true);
      setHasStarted(true);
    }
  }

  function handleSubNow() {
    if (!config) return;

    // Execute substitution
    const { fieldPlayers: newField, benchPlayers: newBench } = executeSubstitution(
      fieldPlayers,
      benchPlayers,
      nextSubIn,
      nextSubOut
    );
    setFieldPlayers(newField);
    setBenchPlayers(newBench);

    // Reset timer and restart it
    setTimerSeconds(config.subIntervalMinutes * 60);
    setHasTimerExpired(false);
    setIsTimerRunning(true);
  }

  function handleReset() {
    if (!config) return;
    setIsTimerRunning(false);
    setTimerSeconds(config.subIntervalMinutes * 60);
    setHasTimerExpired(false);
  }

  function handlePlayerTap(playerId: string, location: 'field' | 'bench') {
    const player = location === 'field'
      ? fieldPlayers.find(p => p.id === playerId)
      : benchPlayers.find(p => p.id === playerId);

    if (!player) return;

    const hasLeft = playersWhoLeft.includes(playerId);

    Alert.alert(
      player.name,
      hasLeft ? 'Add player back to game?' : 'Mark player as left game?',
      hasLeft
        ? [
            {
              text: 'Add Back',
              onPress: () => {
                setPlayersWhoLeft(prev => prev.filter(id => id !== playerId));
              },
            },
            { text: 'Cancel', style: 'cancel' },
          ]
        : [
            {
              text: 'Left Game',
              style: 'destructive',
              onPress: () => {
                setPlayersWhoLeft(prev => [...prev, playerId]);
                // If player is on field, move them to bench
                if (location === 'field') {
                  const { fieldPlayers: newField, benchPlayers: newBench } = manualMovePlayer(
                    fieldPlayers,
                    benchPlayers,
                    playerId,
                    'field'
                  );
                  setFieldPlayers(newField);
                  setBenchPlayers(newBench);
                }
              },
            },
            { text: 'Cancel', style: 'cancel' },
          ]
    );
  }

  function handleGoalPress(playerId: string, location: 'field' | 'bench') {
    const player = location === 'field'
      ? fieldPlayers.find(p => p.id === playerId)
      : benchPlayers.find(p => p.id === playerId);

    if (!player) return;

    Alert.alert(
      'Score Goal',
      `${player.name} scored a goal?`,
      [
        {
          text: 'OK',
          onPress: () => {
            console.log(`Recording goal for ${player.name}, current goals: ${player.currentGameGoals || 0}`);
            if (location === 'field') {
              setFieldPlayers(prev =>
                prev.map(p =>
                  p.id === playerId
                    ? { ...p, currentGameGoals: (p.currentGameGoals || 0) + 1 }
                    : p
                )
              );
            } else {
              setBenchPlayers(prev =>
                prev.map(p =>
                  p.id === playerId
                    ? { ...p, currentGameGoals: (p.currentGameGoals || 0) + 1 }
                    : p
                )
              );
            }
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  }

  function handleMovePress(playerId: string, location: 'field' | 'bench') {
    const player = location === 'field'
      ? fieldPlayers.find(p => p.id === playerId)
      : benchPlayers.find(p => p.id === playerId);

    if (!player) return;

    const targetLocation = location === 'field' ? 'bench' : 'field';

    Alert.alert(
      'Move Player',
      `Move ${player.name} to ${targetLocation}?`,
      [
        {
          text: 'OK',
          onPress: () => {
            const { fieldPlayers: newField, benchPlayers: newBench } = manualMovePlayer(
              fieldPlayers,
              benchPlayers,
              playerId,
              location
            );
            setFieldPlayers(newField);
            setBenchPlayers(newBench);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  }

  function handleAddAbsentPlayer(playerId: string) {
    const player = team?.players.find(p => p.id === playerId);
    if (!player) return;

    Alert.alert(
      'Add Player',
      `Add ${player.name} to the bench?`,
      [
        {
          text: 'OK',
          onPress: () => {
            // Reset their game stats and add to bench
            const resetPlayer = {
              ...player,
              currentGameSeconds: 0,
              currentGameGoals: 0,
            };
            setBenchPlayers(prev => [...prev, resetPlayer]);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  }

  function handleEndGame() {
    Alert.alert(
      'End Game',
      'Are you sure you want to end the game? Player times will be saved to season totals.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End Game',
          style: 'destructive',
          onPress: async () => {
            try {
              // Stop timer
              setIsTimerRunning(false);

              // Cancel any pending throttled save; we'll write the final state now.
              if (pendingSaveTimeoutRef.current) {
                clearTimeout(pendingSaveTimeoutRef.current);
                pendingSaveTimeoutRef.current = null;
              }

              // Collect all players data
              const allPlayers = [...fieldPlayers, ...benchPlayers];

              // Create game record with player stats
              const playerGameStats: PlayerGameStats[] = allPlayers.map(player => ({
                playerId: player.id,
                playerName: player.name,
                secondsPlayed: player.currentGameSeconds || 0,
                goalsScored: player.currentGameGoals || 0,
              }));

              // Final save to the same in-progress record (upsert keeps the
              // gameId stable, so we don't create a duplicate).
              await upsertGameRecord(
                teamId,
                gameIdRef.current,
                gameStartedAtRef.current,
                playerGameStats
              );

              // Navigate back to home screen
              router.replace('/');
            } catch (error) {
              console.error('Error ending game:', error);
              Alert.alert('Error', 'Failed to save game data. Please try again.');
            }
          },
        },
      ]
    );
  }

  if (!team || !config) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Invalid game configuration</Text>
      </View>
    );
  }

  const isNextSubPlayer = (playerId: string, location: 'field' | 'bench') => {
    if (location === 'field') {
      return nextSubOut.some(p => p.id === playerId);
    } else {
      return nextSubIn.some(p => p.id === playerId);
    }
  };

  return (
    <View style={[styles.container, hasTimerExpired && styles.expiredContainer]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerText}>
          {fieldPlayers.length} on field | {benchPlayers.length} on bench
        </Text>
      </View>

      {/* Timer */}
      <View style={[styles.timerContainer, hasTimerExpired && styles.timerExpired]}>
        <Text style={styles.timerText}>{formatTime(timerSeconds)}</Text>
        <View style={styles.timerButtons}>
          <TouchableOpacity style={styles.timerButton} onPress={handleStartStop}>
            <Text style={styles.timerButtonText}>
              {isTimerRunning ? 'Stop' : 'Start'}
            </Text>
          </TouchableOpacity>
          {hasStarted && (
            <TouchableOpacity style={styles.timerButton} onPress={handleSubNow}>
              <Text style={styles.timerButtonText}>Sub Now</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.timerButton} onPress={handleReset}>
            <Text style={styles.timerButtonText}>Reset</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.scrollContent}>
        {/* Field Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>ON FIELD</Text>
          {fieldPlayers.map(player => {
            const hasLeft = playersWhoLeft.includes(player.id);
            return (
              <View
                key={player.id}
                style={[
                  styles.playerCard,
                  styles.fieldCard,
                  isNextSubPlayer(player.id, 'field') && styles.nextSubCard,
                  hasLeft && styles.leftGameCard,
                ]}
              >
                <TouchableOpacity
                  style={styles.playerInfo}
                  onPress={() => handlePlayerTap(player.id, 'field')}
                >
                  <Text style={[styles.playerName, hasLeft && styles.leftGameText]}>
                    {player.name}
                    {isNextSubPlayer(player.id, 'field') && ' ↓'}
                    {hasLeft && ' (Left)'}
                  </Text>
                  <Text style={styles.playerTime}>
                    Time: {formatDetailedDuration(player.currentGameSeconds)} | Goals:{' '}
                    {player.currentGameGoals}
                  </Text>
                </TouchableOpacity>
                <View style={styles.playerActions}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleGoalPress(player.id, 'field')}
                  >
                    <Text style={styles.actionButtonText}>⚽</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleMovePress(player.id, 'field')}
                  >
                    <Text style={styles.actionButtonText}>↓</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>

        {/* Next Sub Indicator */}
        {(nextSubIn.length > 0 || nextSubOut.length > 0) && (
          <View style={styles.subIndicator}>
            <Text style={styles.subIndicatorTitle}>NEXT SUB:</Text>
            {nextSubIn.length > 0 && (
              <Text style={styles.subIndicatorText}>
                ↑ In: {nextSubIn.map(p => p.name).join(', ')}
              </Text>
            )}
            {nextSubOut.length > 0 && (
              <Text style={styles.subIndicatorText}>
                ↓ Out: {nextSubOut.map(p => p.name).join(', ')}
              </Text>
            )}
          </View>
        )}

        {/* Bench Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>ON BENCH</Text>
          {benchPlayers.length === 0 ? (
            <Text style={styles.emptyText}>No players on bench</Text>
          ) : (
            benchPlayers.map(player => {
              const hasLeft = playersWhoLeft.includes(player.id);
              return (
                <View
                  key={player.id}
                  style={[
                    styles.playerCard,
                    styles.benchCard,
                    isNextSubPlayer(player.id, 'bench') && styles.nextSubCard,
                    hasLeft && styles.leftGameCard,
                  ]}
                >
                  <TouchableOpacity
                    style={styles.playerInfo}
                    onPress={() => handlePlayerTap(player.id, 'bench')}
                  >
                    <Text style={[styles.playerName, hasLeft && styles.leftGameText]}>
                      {player.name}
                      {isNextSubPlayer(player.id, 'bench') && ' ↑'}
                      {hasLeft && ' (Left)'}
                    </Text>
                    <Text style={styles.playerTime}>
                      Time: {formatDetailedDuration(player.currentGameSeconds)} | Goals:{' '}
                      {player.currentGameGoals}
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.playerActions}>
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => handleGoalPress(player.id, 'bench')}
                    >
                      <Text style={styles.actionButtonText}>⚽</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => handleMovePress(player.id, 'bench')}
                    >
                      <Text style={styles.actionButtonText}>↑</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Absent Players Section */}
        {absentPlayers.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>ABSENT PLAYERS</Text>
            <Text style={styles.absentSubtext}>Tap to add if they arrive</Text>
            {absentPlayers.map(player => (
              <TouchableOpacity
                key={player.id}
                style={[styles.playerCard, styles.absentCard]}
                onPress={() => handleAddAbsentPlayer(player.id)}
              >
                <View style={styles.playerInfo}>
                  <Text style={styles.playerName}>{player.name}</Text>
                  <Text style={styles.playerTime}>Not playing</Text>
                </View>
                <View style={styles.addButton}>
                  <Text style={styles.addButtonText}>+</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* End Game Button */}
      <TouchableOpacity style={styles.endGameButton} onPress={handleEndGame}>
        <Text style={styles.endGameButtonText}>End Game</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  expiredContainer: {
    backgroundColor: colors.expiredLight,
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
  header: {
    padding: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  headerText: {
    color: colors.textLight,
    fontSize: 14,
    fontWeight: 'bold',
  },
  timerContainer: {
    padding: 20,
    backgroundColor: colors.card,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: colors.border,
  },
  timerExpired: {
    backgroundColor: colors.expired,
  },
  timerText: {
    fontSize: 48,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 16,
  },
  timerButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  timerButton: {
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  timerButtonText: {
    color: colors.textLight,
    fontWeight: 'bold',
    fontSize: 14,
  },
  scrollContent: {
    flex: 1,
  },
  section: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textSecondary,
    marginBottom: 12,
  },
  playerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 8,
    marginBottom: 10,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  fieldCard: {
    backgroundColor: colors.field,
  },
  benchCard: {
    backgroundColor: colors.bench,
  },
  nextSubCard: {
    borderWidth: 2,
    borderColor: colors.warning,
    backgroundColor: colors.nextSub,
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
    fontSize: 12,
    color: colors.textSecondary,
  },
  subIndicator: {
    padding: 16,
    backgroundColor: colors.info,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 8,
  },
  subIndicatorTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.textLight,
    marginBottom: 4,
  },
  subIndicatorText: {
    fontSize: 12,
    color: colors.textLight,
    marginTop: 2,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  endGameButton: {
    backgroundColor: colors.error,
    padding: 16,
    margin: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  endGameButtonText: {
    color: colors.textLight,
    fontSize: 16,
    fontWeight: 'bold',
  },
  playerActions: {
    flexDirection: 'row',
    gap: 8,
    marginLeft: 8,
  },
  actionButton: {
    backgroundColor: colors.primary,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.textLight,
  },
  leftGameCard: {
    opacity: 0.5,
    backgroundColor: colors.backgroundGray,
  },
  leftGameText: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  absentSubtext: {
    fontSize: 12,
    color: colors.textSecondary,
    fontStyle: 'italic',
    marginBottom: 12,
    marginTop: -8,
  },
  absentCard: {
    backgroundColor: colors.backgroundGray,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  addButton: {
    backgroundColor: colors.info,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  addButtonText: {
    fontSize: 24,
    color: colors.textLight,
    fontWeight: 'bold',
  },
});
