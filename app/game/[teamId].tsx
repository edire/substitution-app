import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  AppState,
  Modal,
  TextInput,
} from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useTeams } from '../../contexts/TeamContext';
import { colors } from '../../constants/colors';
import { radius, shadow, type } from '../../constants/theme';
import { formatTime, formatDetailedDuration } from '../../utils/time';
import { playBeepSound } from '../../utils/audio';
import {
  initializeGamePositions,
  calculateNextSub,
  executeSubstitution,
  manualMovePlayer,
  resetCurrentGameTimes,
  pickGoalie,
  seasonGoalieSeconds,
} from '../../services/substitution';
import { Player, GameConfig, GameRecord, PlayerGameStats, NextSubOverride } from '../../types';
import { FormationPicker } from '../../components/FormationPicker';
import { Checkbox, Radio } from '../../components/Controls';
import { formatFormation, formationSize, lineSlotIndexes, syncSlots } from '../../utils/formation';

type StatKey = 'currentGameGoals' | 'currentGameAssists' | 'currentGameSaves';

const STAT_OPTIONS: { key: StatKey; label: string; pluralLabel: string; icon: string }[] = [
  { key: 'currentGameGoals', label: 'Goal', pluralLabel: 'Goals', icon: '⚽' },
  { key: 'currentGameAssists', label: 'Assist', pluralLabel: 'Assists', icon: '👟' },
  { key: 'currentGameSaves', label: 'Epic Save', pluralLabel: 'Epic Saves', icon: '🧤' },
];

// Working copy while editing a player's stats in the player menu
interface StatDraft {
  stats: Record<StatKey, number>;
  minutes: string;
  seconds: string;
  initialSeconds: number;           // Time is only overwritten if the coach changed it
}

function toGameStats(players: Player[]): PlayerGameStats[] {
  return players.map(p => ({
    playerId: p.id,
    playerName: p.name,
    secondsPlayed: p.currentGameSeconds || 0,
    goalsScored: p.currentGameGoals || 0,
    assists: p.currentGameAssists || 0,
    saves: p.currentGameSaves || 0,
    goalieSeconds: p.currentGameGoalieSeconds || 0,
  }));
}

// "⚽2 👟1" for the field chips; empty when there's nothing to show
function compactStats(p: Player): string {
  return STAT_OPTIONS.filter(o => (p[o.key] || 0) > 0)
    .map(o => `${o.icon}${p[o.key]}`)
    .join(' ');
}

export default function GameScreen() {
  // New games arrive with `config` from game setup; continued games with `resumeGameId`
  const { teamId, config: configParam, resumeGameId } = useLocalSearchParams<{
    teamId: string;
    config?: string;
    resumeGameId?: string;
  }>();
  const { getTeam, upsertGameRecord } = useTeams();
  const router = useRouter();
  const team = getTeam(teamId);

  // Captured once: the record keeps changing as this screen saves to it
  const [resumeRecord] = useState(() =>
    resumeGameId ? team?.gameHistory.find(g => g.id === resumeGameId) : undefined
  );
  const config: GameConfig | null =
    resumeRecord?.resume?.config ?? (configParam ? JSON.parse(configParam) : null);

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
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  // Editable mid-game; starts from the value chosen in game setup
  const [subIntervalMinutes, setSubIntervalMinutes] = useState(config?.subIntervalMinutes ?? 0);
  const [isIntervalModalVisible, setIsIntervalModalVisible] = useState(false);
  const [intervalInput, setIntervalInput] = useState('');
  // Player menu: stats, moves, next-sub toggle, left game, stat editing
  const [menuPlayerId, setMenuPlayerId] = useState<string | null>(null);
  const [menuMode, setMenuMode] = useState<'actions' | 'edit'>('actions');
  const [statDraft, setStatDraft] = useState<StatDraft | null>(null);
  // Coach's pick for the next sub; null means use the automatic suggestion
  const [nextSubOverride, setNextSubOverride] = useState<NextSubOverride | null>(null);
  const [isNextSubEditorVisible, setIsNextSubEditorVisible] = useState(false);
  const [draftOutIds, setDraftOutIds] = useState<string[]>([]);
  const [draftInIds, setDraftInIds] = useState<string[]>([]);
  const [draftGoalieId, setDraftGoalieId] = useState<string | null>(null);
  // Positions: the formation can change mid-game; slotIds holds outfield players by spot
  const [formation, setFormation] = useState<number[] | undefined>(config?.formation);
  const [slotIds, setSlotIds] = useState<(string | null)[]>([]);
  const [isFormationModalVisible, setIsFormationModalVisible] = useState(false);
  const [draftFormation, setDraftFormation] = useState<number[] | undefined>(undefined);
  // Set after "Swap with…": the next player (or open spot) tapped trades places with this one
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null);
  // Goalie rotation. nextGoalieId: undefined = pick one when a change is due,
  // null = keep the current goalie through the next sub
  const hasGoalie = !!config?.hasGoalie;
  const goalieEverySubs = Math.max(1, config?.goalieEverySubs ?? 2);
  const [goalieId, setGoalieId] = useState<string | null>(null);
  const [nextGoalieId, setNextGoalieId] = useState<string | null | undefined>(undefined);
  const [subsSinceGoalieChange, setSubsSinceGoalieChange] = useState(0);
  // Earlier games only; this game's goalie time is on each player
  const [seasonGoalie] = useState(() =>
    seasonGoalieSeconds(team?.gameHistory ?? [], resumeRecord?.id)
  );

  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  // Wall-clock anchor so we can compute elapsed time correctly even when
  // JS timers get throttled/paused (app backgrounded, screen off, Doze).
  const lastTickAtRef = useRef<number>(Date.now());
  const keepAwakeTag = 'game-timer';

  // Stable game-record identity for continuous in-progress persistence.
  const gameIdRef = useRef<string>(resumeRecord?.id ?? Crypto.randomUUID());
  const gameStartedAtRef = useRef<number>(resumeRecord?.date ?? Date.now());
  // Throttle state: save at most once every SAVE_MIN_INTERVAL_MS, with a
  // trailing save for any changes that arrived during the cooldown window.
  const lastSaveAtRef = useRef<number>(0);
  const pendingSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const latestRecordRef = useRef<GameRecord | null>(null);
  // Once End Game saves, no later save may overwrite the ended record
  const hasEndedRef = useRef(false);
  // The context recreates upsertGameRecord on every save; a ref keeps effects
  // from re-running (and re-saving) each time, and avoids stale team data.
  const upsertRef = useRef(upsertGameRecord);
  upsertRef.current = upsertGameRecord;
  // Read by the clock tick, which is set up once per start
  const goalieIdRef = useRef<string | null>(null);
  goalieIdRef.current = goalieId;

  // Identity keys: field and bench players change every second as times tick,
  // so effects that only care about who is where depend on these instead
  const fieldIdsKey = fieldPlayers.map(p => p.id).join(',');
  const benchIdsKey = benchPlayers.map(p => p.id).join(',');
  const outfieldIdsKey = fieldPlayers.filter(p => p.id !== goalieId).map(p => p.id).join(',');

  // Get absent players for display
  const absentPlayers = team?.players.filter(
    p => config?.absentPlayerIds.includes(p.id) && !benchPlayers.some(bp => bp.id === p.id) && !fieldPlayers.some(fp => fp.id === p.id)
  ) || [];

  // Initialize game on mount
  useEffect(() => {
    const cleanup = () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      deactivateKeepAwake(keepAwakeTag);
    };
    if (!team || !config) return cleanup;

    // Continuing a saved game: restore positions, stats and timer from the snapshot
    const snapshot = resumeRecord?.resume;
    if (resumeRecord && snapshot) {
      const statsById = new Map(resumeRecord.playerStats.map(ps => [ps.playerId, ps]));
      const restore = (ids: string[]): Player[] =>
        ids.flatMap(id => {
          const player = team.players.find(p => p.id === id);
          if (!player) return []; // removed from the roster since
          const ps = statsById.get(id);
          return [{
            ...player,
            currentGameSeconds: ps?.secondsPlayed ?? 0,
            currentGameGoals: ps?.goalsScored ?? 0,
            currentGameAssists: ps?.assists ?? 0,
            currentGameSaves: ps?.saves ?? 0,
            currentGameGoalieSeconds: ps?.goalieSeconds ?? 0,
          }];
        });

      setFieldPlayers(restore(snapshot.fieldPlayerIds));
      setBenchPlayers(restore(snapshot.benchPlayerIds));
      setPlayersWhoLeft(snapshot.playersWhoLeft);
      setTimerSeconds(snapshot.timerSeconds);
      setHasTimerExpired(snapshot.timerSeconds <= 0);
      setElapsedSeconds(snapshot.elapsedSeconds);
      setNextSubOverride(snapshot.nextSubOverride ?? null);
      setGoalieId(snapshot.goalieId ?? null);
      setNextGoalieId(snapshot.nextGoalieId);
      setSubsSinceGoalieChange(snapshot.subsSinceGoalieChange ?? 0);
      setSlotIds(snapshot.slotIds ?? []);
      setHasStarted(true);
      return cleanup;
    }

    // Get available players (not absent)
    const availablePlayers = team.players.filter(
      p => !config.absentPlayerIds.includes(p.id)
    );

    // Reset current game times
    const resetPlayers = resetCurrentGameTimes(availablePlayers);

    // Initialize positions
    let { fieldPlayers: initialField, benchPlayers: initialBench } =
      initializeGamePositions(resetPlayers, config.fieldPlayerCount);

    // The first goalie is whoever is due by goalie time; if they'd have started
    // on the bench, they start in place of the starter with the most season time
    if (config.hasGoalie) {
      const goalie = pickGoalie(resetPlayers, seasonGoalie);
      if (goalie && initialField.length > 0) {
        if (!initialField.some(p => p.id === goalie.id)) {
          const bumped = initialField[initialField.length - 1];
          initialField = [...initialField.slice(0, -1), goalie];
          initialBench = [bumped, ...initialBench.filter(p => p.id !== goalie.id)];
        }
        setGoalieId(goalie.id);
      }
    }

    // The next-sub effect works out the first rotation from here
    setFieldPlayers(initialField);
    setBenchPlayers(initialBench);

    // Set initial timer
    setTimerSeconds(config.subIntervalMinutes * 60);

    return cleanup;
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

      setElapsedSeconds(prev => prev + elapsedSec);

      setFieldPlayers(prev =>
        prev.map(p => ({
          ...p,
          currentGameSeconds: p.currentGameSeconds + elapsedSec,
          currentGameGoalieSeconds:
            p.id === goalieIdRef.current
              ? (p.currentGameGoalieSeconds || 0) + elapsedSec
              : p.currentGameGoalieSeconds,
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

      const goalie = hasGoalie ? { currentId: goalieId, nextId: nextGoalieId ?? null } : undefined;

      if (nextSubOverride) {
        // A goalie change still applies on top of the coach's pick: the new
        // goalie comes on (or stays on) and the goalie staying in goal can't come off
        const changingTo = goalie?.nextId && goalie.nextId !== goalieId ? goalie.nextId : null;
        const stayingGoalieId = changingTo ?? goalieId;
        setNextSubIn(activeBenchPlayers.filter(p => nextSubOverride.inIds.includes(p.id) || p.id === changingTo));
        setNextSubOut(activeFieldPlayers.filter(p => nextSubOverride.outIds.includes(p.id) && p.id !== stayingGoalieId));
        return;
      }

      const { nextSubIn: newSubIn, nextSubOut: newSubOut } = calculateNextSub(
        activeFieldPlayers,
        activeBenchPlayers,
        config?.fieldPlayerCount || 7,
        goalie
      );
      setNextSubIn(newSubIn);
      setNextSubOut(newSubOut);
    }
  }, [fieldPlayers, benchPlayers, playersWhoLeft, nextSubOverride, goalieId, nextGoalieId]);

  // The goalie must be on the field; moving them off or marking them left empties the goal
  useEffect(() => {
    if (goalieId && !fieldPlayers.some(p => p.id === goalieId)) setGoalieId(null);
  }, [fieldIdsKey, goalieId]);

  // Choose the next goalie once a change is due (or the goal is empty). The pick
  // is stored, so the random tie-break doesn't reshuffle on every clock tick.
  useEffect(() => {
    if (!hasGoalie || fieldPlayers.length === 0) return;
    const pool = [...fieldPlayers, ...benchPlayers].filter(p => !playersWhoLeft.includes(p.id));

    if (typeof nextGoalieId === 'string') {
      // Drop a pick that's no longer possible (left the game, or already in goal)
      if (nextGoalieId === goalieId || !pool.some(p => p.id === nextGoalieId)) {
        setNextGoalieId(undefined);
      }
      return;
    }
    const isDue = !goalieId || subsSinceGoalieChange + 1 >= goalieEverySubs;
    if (nextGoalieId === undefined && isDue) {
      const pick = pickGoalie(pool.filter(p => p.id !== goalieId), seasonGoalie);
      if (pick) setNextGoalieId(pick.id);
    }
  }, [fieldIdsKey, benchIdsKey, playersWhoLeft, goalieId, nextGoalieId, subsSinceGoalieChange]);

  // Keep formation spots matched to who's in the outfield
  useEffect(() => {
    if (!formation) return;
    const ids = outfieldIdsKey ? outfieldIdsKey.split(',') : [];
    setSlotIds(prev => {
      const next = syncSlots(prev, ids, formationSize(formation));
      return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
    });
  }, [outfieldIdsKey, formation]);

  // Continuously persist the in-progress game so stats survive app close/crash
  // without needing to hit End Game. Writes are throttled to once per 5s, with
  // an immediate flush when the app backgrounds or the screen unmounts.
  const SAVE_MIN_INTERVAL_MS = 5000;
  useEffect(() => {
    if (!hasStarted || !config || hasEndedRef.current) return;

    latestRecordRef.current = buildGameRecord();

    const doSave = () => {
      pendingSaveTimeoutRef.current = null;
      lastSaveAtRef.current = Date.now();
      if (!latestRecordRef.current) return;
      upsertRef.current(teamId, latestRecordRef.current)
        .catch(err => console.error('Failed to persist in-progress game:', err));
    };

    const since = Date.now() - lastSaveAtRef.current;
    if (pendingSaveTimeoutRef.current) clearTimeout(pendingSaveTimeoutRef.current);
    if (since >= SAVE_MIN_INTERVAL_MS) {
      doSave();
    } else {
      pendingSaveTimeoutRef.current = setTimeout(doSave, SAVE_MIN_INTERVAL_MS - since);
    }
  }, [fieldPlayers, benchPlayers, playersWhoLeft, hasStarted, timerSeconds, subIntervalMinutes, elapsedSeconds, nextSubOverride, goalieId, nextGoalieId, subsSinceGoalieChange, slotIds, formation]);

  // Flush pending save immediately on background / unmount so partial state
  // isn't left unwritten when the OS kills the app.
  useEffect(() => {
    const flush = () => {
      if (pendingSaveTimeoutRef.current) {
        clearTimeout(pendingSaveTimeoutRef.current);
        pendingSaveTimeoutRef.current = null;
      }
      if (!hasStarted || !latestRecordRef.current) return;
      lastSaveAtRef.current = Date.now();
      upsertRef.current(teamId, latestRecordRef.current)
        .catch(err => console.error('Failed to flush in-progress game:', err));
    };

    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, [hasStarted, teamId]);

  // Current game as a saveable record, including the snapshot needed to continue it
  function buildGameRecord(endedAt?: number): GameRecord {
    return {
      id: gameIdRef.current,
      date: gameStartedAtRef.current,
      playerStats: toGameStats([...fieldPlayers, ...benchPlayers]),
      endedAt,
      resume: {
        config: { ...config!, subIntervalMinutes, formation },
        fieldPlayerIds: fieldPlayers.map(p => p.id),
        benchPlayerIds: benchPlayers.map(p => p.id),
        playersWhoLeft,
        timerSeconds,
        elapsedSeconds,
        nextSubOverride: nextSubOverride ?? undefined,
        goalieId,
        nextGoalieId,
        subsSinceGoalieChange,
        slotIds: formation ? slotIds : undefined,
      },
    };
  }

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
    setNextSubOverride(null); // The coach's pick applied; go back to suggestions

    const changingTo = hasGoalie && nextGoalieId && nextGoalieId !== goalieId ? nextGoalieId : null;

    // Players coming on take the spots of those coming off. An old goalie who
    // stays on takes the new goalie's spot. Anything left over is sorted out
    // by the formation sync.
    if (formation) {
      const oldGoalieStays =
        !!changingTo && !!goalieId && !nextSubOut.some(p => p.id === goalieId);
      setSlotIds(prev => {
        const next = [...prev];
        if (changingTo && next.includes(changingTo)) {
          next[next.indexOf(changingTo)] = oldGoalieStays ? goalieId : null;
        }
        const incoming = nextSubIn.filter(p => p.id !== changingTo).map(p => p.id);
        nextSubOut
          .map(p => p.id)
          .filter(id => next.includes(id))
          .forEach((id, i) => {
            next[next.indexOf(id)] = incoming[i] ?? null;
          });
        return next;
      });
    }

    if (hasGoalie) {
      if (changingTo) {
        setGoalieId(changingTo);
        setSubsSinceGoalieChange(0);
      } else {
        setSubsSinceGoalieChange(n => n + 1);
      }
      setNextGoalieId(undefined);
    }

    // Reset timer and restart it
    setTimerSeconds(subIntervalMinutes * 60);
    setHasTimerExpired(false);
    setIsTimerRunning(true);
  }

  function handleReset() {
    if (!config) return;
    setIsTimerRunning(false);
    setTimerSeconds(subIntervalMinutes * 60);
    setHasTimerExpired(false);
  }

  function openIntervalModal() {
    setIntervalInput(String(subIntervalMinutes));
    setIsIntervalModalVisible(true);
  }

  function handleSaveInterval() {
    const minutes = parseInt(intervalInput);
    if (isNaN(minutes) || minutes <= 0) {
      Alert.alert('Invalid Input', 'Please enter a valid number of minutes');
      return;
    }

    // Shift the countdown by the change so time already elapsed in this
    // interval still counts (e.g. 10 -> 8 min with 7:00 left leaves 5:00).
    const next = timerSeconds + (minutes - subIntervalMinutes) * 60;
    if (timerSeconds > 0 && next <= 0) playBeepSound();
    setTimerSeconds(next);
    setHasTimerExpired(next <= 0);
    setSubIntervalMinutes(minutes);
    setIsIntervalModalVisible(false);
  }

  function openPlayerMenu(playerId: string) {
    setMenuMode('actions');
    setMenuPlayerId(playerId);
  }

  function closePlayerMenu() {
    setMenuPlayerId(null);
    setStatDraft(null);
  }

  // Applies to whichever list (field or bench) holds the player
  function updatePlayer(playerId: string, update: (p: Player) => Player) {
    const apply = (prev: Player[]) => prev.map(p => (p.id === playerId ? update(p) : p));
    setFieldPlayers(apply);
    setBenchPlayers(apply);
  }

  // A player moved or removed by hand no longer belongs in the coach's next-sub pick
  function dropFromOverride(playerId: string) {
    setNextSubOverride(prev => prev && {
      inIds: prev.inIds.filter(id => id !== playerId),
      outIds: prev.outIds.filter(id => id !== playerId),
    });
  }

  function recordStat(stat: StatKey) {
    if (!menuPlayerId) return;
    updatePlayer(menuPlayerId, p => ({ ...p, [stat]: (p[stat] || 0) + 1 }));
    closePlayerMenu();
  }

  function movePlayerNow(playerId: string) {
    const from = fieldPlayers.some(p => p.id === playerId) ? 'field' : 'bench';
    const { fieldPlayers: newField, benchPlayers: newBench } = manualMovePlayer(
      fieldPlayers,
      benchPlayers,
      playerId,
      from
    );
    setFieldPlayers(newField);
    setBenchPlayers(newBench);
    dropFromOverride(playerId);
    closePlayerMenu();
  }

  // Adds or removes the player from the upcoming sub, starting from what's shown now
  function toggleSubNext(playerId: string) {
    const onField = fieldPlayers.some(p => p.id === playerId);
    const inIds = nextSubIn.map(p => p.id);
    const outIds = nextSubOut.map(p => p.id);
    const toggle = (ids: string[]) =>
      ids.includes(playerId) ? ids.filter(id => id !== playerId) : [...ids, playerId];
    setNextSubOverride(onField ? { inIds, outIds: toggle(outIds) } : { inIds: toggle(inIds), outIds });
    closePlayerMenu();
  }

  function toggleLeftGame(playerId: string) {
    if (playersWhoLeft.includes(playerId)) {
      setPlayersWhoLeft(prev => prev.filter(id => id !== playerId));
    } else {
      setPlayersWhoLeft(prev => [...prev, playerId]);
      // If player is on field, move them to bench
      if (fieldPlayers.some(p => p.id === playerId)) {
        const { fieldPlayers: newField, benchPlayers: newBench } = manualMovePlayer(
          fieldPlayers,
          benchPlayers,
          playerId,
          'field'
        );
        setFieldPlayers(newField);
        setBenchPlayers(newBench);
      }
      dropFromOverride(playerId);
    }
    closePlayerMenu();
  }

  // A tap on a player opens their menu, unless a swap is waiting for its second player
  function handlePlayerPress(playerId: string) {
    if (!swapSourceId) {
      openPlayerMenu(playerId);
      return;
    }
    if (swapSourceId !== playerId && !playersWhoLeft.includes(playerId)) {
      swapPlayers(swapSourceId, playerId);
    }
    setSwapSourceId(null);
  }

  function startSwap(playerId: string) {
    setSwapSourceId(playerId);
    closePlayerMenu();
  }

  /**
   * Two players trade places: goal, formation spot, or field and bench. A field
   * and bench pair is a one-for-one sub; two bench players have nothing to trade.
   */
  function swapPlayers(aId: string, bId: string) {
    const aOnField = fieldPlayers.some(p => p.id === aId);
    const bOnField = fieldPlayers.some(p => p.id === bId);
    if (!aOnField && !bOnField) return;
    const swapId = (id: string) => (id === aId ? bId : id === bId ? aId : id);

    if (aOnField !== bOnField) {
      const onId = aOnField ? bId : aId;
      const offId = aOnField ? aId : bId;
      const comingOn = benchPlayers.find(p => p.id === onId);
      const goingOff = fieldPlayers.find(p => p.id === offId);
      if (!comingOn || !goingOff) return;
      setFieldPlayers(prev => prev.map(p => (p.id === offId ? comingOn : p)));
      setBenchPlayers(prev => prev.map(p => (p.id === onId ? goingOff : p)));
      dropFromOverride(aId);
      dropFromOverride(bId);
    }
    if (goalieId === aId || goalieId === bId) {
      setGoalieId(swapId(goalieId));
      setSubsSinceGoalieChange(0);
      setNextGoalieId(undefined);
    }
    setSlotIds(prev => prev.map(id => id && swapId(id)));
  }

  // Swap target was an open formation spot (or the empty goal when slotIndex is null)
  function moveToOpenSpot(slotIndex: number | null) {
    const playerId = swapSourceId;
    setSwapSourceId(null);
    if (!playerId) return;

    if (!fieldPlayers.some(p => p.id === playerId)) {
      const { fieldPlayers: newField, benchPlayers: newBench } = manualMovePlayer(
        fieldPlayers,
        benchPlayers,
        playerId,
        'bench'
      );
      setFieldPlayers(newField);
      setBenchPlayers(newBench);
      dropFromOverride(playerId);
    }
    if (slotIndex === null) {
      setGoalieId(playerId);
      setSubsSinceGoalieChange(0);
      setNextGoalieId(undefined);
      return;
    }
    if (goalieId === playerId) setGoalieId(null);
    setSlotIds(prev =>
      prev.map((id, i) => (i === slotIndex ? playerId : id === playerId ? null : id))
    );
  }

  // Into goal right away. The old goalie takes this player's place (spot or bench).
  function putInGoalNow(playerId: string) {
    closePlayerMenu();
    if (goalieId) {
      swapPlayers(playerId, goalieId);
      return;
    }
    if (!fieldPlayers.some(p => p.id === playerId)) {
      const { fieldPlayers: newField, benchPlayers: newBench } = manualMovePlayer(
        fieldPlayers,
        benchPlayers,
        playerId,
        'bench'
      );
      setFieldPlayers(newField);
      setBenchPlayers(newBench);
      dropFromOverride(playerId);
    }
    setGoalieId(playerId);
    setSubsSinceGoalieChange(0);
    setNextGoalieId(undefined);
  }

  function changeGoalieNow() {
    const pool = [...activeField, ...activeBench].filter(p => p.id !== goalieId);
    const nextId = typeof nextGoalieId === 'string' ? nextGoalieId : pickGoalie(pool, seasonGoalie)?.id;
    if (!nextId) {
      closePlayerMenu();
      Alert.alert('No Goalie Available', 'Nobody else can play goalie right now.');
      return;
    }
    putInGoalNow(nextId);
  }

  function toggleGoalieNext(playerId: string) {
    setNextGoalieId(nextGoalieId === playerId ? null : playerId);
    closePlayerMenu();
  }

  function openFormationModal() {
    setDraftFormation(formation);
    setIsFormationModalVisible(true);
  }

  function saveFormation() {
    const size = draftFormation ? formationSize(draftFormation) : 0;
    // Everyone keeps their order (back line first) and flows into the new shape
    setSlotIds(prev => {
      const placed = prev.filter((id): id is string => !!id);
      const unplaced = outfieldIdsKey.split(',').filter(id => id && !placed.includes(id));
      const ordered = [...placed, ...unplaced];
      return Array.from({ length: size }, (_, i) => ordered[i] ?? null);
    });
    setFormation(draftFormation);
    setIsFormationModalVisible(false);
  }

  function openStatEditor(player: Player) {
    const seconds = player.currentGameSeconds;
    setStatDraft({
      stats: {
        currentGameGoals: player.currentGameGoals || 0,
        currentGameAssists: player.currentGameAssists || 0,
        currentGameSaves: player.currentGameSaves || 0,
      },
      minutes: String(Math.floor(seconds / 60)),
      seconds: String(seconds % 60).padStart(2, '0'),
      initialSeconds: seconds,
    });
    setMenuMode('edit');
  }

  function adjustDraftStat(stat: StatKey, delta: number) {
    setStatDraft(prev => prev && {
      ...prev,
      stats: { ...prev.stats, [stat]: Math.max(0, prev.stats[stat] + delta) },
    });
  }

  function saveStatEdits() {
    if (!menuPlayerId || !statDraft) return;
    const editedSeconds =
      (parseInt(statDraft.minutes) || 0) * 60 + (parseInt(statDraft.seconds) || 0);
    // The clock keeps running while the menu is open, so only overwrite time
    // if it was actually edited; otherwise those seconds would be lost.
    const timeChanged = editedSeconds !== statDraft.initialSeconds;
    updatePlayer(menuPlayerId, p => ({
      ...p,
      ...statDraft.stats,
      currentGameSeconds: timeChanged ? editedSeconds : p.currentGameSeconds,
    }));
    closePlayerMenu();
  }

  function openNextSubEditor() {
    const goalieDraft = typeof nextGoalieId === 'string' ? nextGoalieId : null;
    setDraftGoalieId(goalieDraft);
    setDraftOutIds(nextSubOut.map(p => p.id).filter(id => id !== goalieDraft));
    setDraftInIds(nextSubIn.map(p => p.id).filter(id => id !== goalieDraft));
    setIsNextSubEditorVisible(true);
  }

  function toggleDraftId(setIds: React.Dispatch<React.SetStateAction<string[]>>, playerId: string) {
    setIds(prev => (prev.includes(playerId) ? prev.filter(id => id !== playerId) : [...prev, playerId]));
  }

  function saveNextSub() {
    setNextSubOverride({
      inIds: draftInIds.filter(id => draftOnList.some(p => p.id === id)),
      outIds: draftOutIds.filter(id => draftOffList.some(p => p.id === id)),
    });
    if (hasGoalie) setNextGoalieId(draftGoalieId);
    setIsNextSubEditorVisible(false);
  }

  function resetNextSub() {
    setNextSubOverride(null);
    setNextGoalieId(undefined);
    setIsNextSubEditorVisible(false);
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
              currentGameAssists: 0,
              currentGameSaves: 0,
              currentGameGoalieSeconds: 0,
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
      'Player times will be saved to season totals. If you end it by mistake, you can continue it from the team screen.',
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

              // Final save to the same in-progress record (upsert keeps the
              // gameId stable, so we don't create a duplicate). The resume
              // snapshot stays so an accidental End Game can be undone.
              const finalRecord = buildGameRecord(Date.now());
              hasEndedRef.current = true;
              latestRecordRef.current = finalRecord;
              await upsertRef.current(teamId, finalRecord);

              // Back to the team screen, where the game shows under Recent Games
              router.dismissTo(`/team/${teamId}`);
            } catch (error) {
              hasEndedRef.current = false; // keep autosaving; the game is still live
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

  const activeField = fieldPlayers.filter(p => !playersWhoLeft.includes(p.id));
  const activeBench = benchPlayers.filter(p => !playersWhoLeft.includes(p.id));
  const playerById = (id: string | null | undefined) =>
    id ? [...fieldPlayers, ...benchPlayers].find(p => p.id === id) : undefined;
  const goalie = playerById(goalieId);
  const nextGoalie = typeof nextGoalieId === 'string' ? playerById(nextGoalieId) : undefined;
  const subsUntilGoalieChange = goalieEverySubs - subsSinceGoalieChange;

  // Next Sub editor lists. The goalie staying in goal can't come off, and the
  // chosen new goalie is handled by the goalie choice, not the checklists.
  const draftStayingGoalieId = draftGoalieId ?? goalieId;
  const draftOffList = activeField.filter(p => p.id !== draftStayingGoalieId);
  const draftOnList = activeBench.filter(p => p.id !== draftGoalieId);
  const draftGoalieFromBench = !!draftGoalieId && activeBench.some(p => p.id === draftGoalieId);
  const draftFieldCount =
    activeField.length -
    draftOutIds.filter(id => draftOffList.some(p => p.id === id)).length +
    draftInIds.filter(id => draftOnList.some(p => p.id === id)).length +
    (draftGoalieFromBench ? 1 : 0);

  // Formation view: spots by line, plus anyone on the field beyond the formation
  const slotLines = formation ? lineSlotIndexes(formation) : [];
  const extraOutfield = formation
    ? fieldPlayers.filter(p => p.id !== goalieId && !slotIds.includes(p.id))
    : [];

  const menuPlayer = menuPlayerId
    ? [...fieldPlayers, ...benchPlayers].find(p => p.id === menuPlayerId)
    : undefined;
  const menuOnField = !!menuPlayer && fieldPlayers.some(p => p.id === menuPlayer.id);
  const menuHasLeft = !!menuPlayer && playersWhoLeft.includes(menuPlayer.id);
  const menuSubNext = !!menuPlayer && isNextSubPlayer(menuPlayer.id, menuOnField ? 'field' : 'bench');
  const menuIsGoalie = !!menuPlayer && menuPlayer.id === goalieId;
  const swapSource = playerById(swapSourceId);

  // Tapping a card opens the player menu
  const renderPlayerCard = (player: Player, location: 'field' | 'bench') => {
    const hasLeft = playersWhoLeft.includes(player.id);
    const isNext = isNextSubPlayer(player.id, location);
    const isGoalie = player.id === goalieId;
    return (
      <TouchableOpacity
        key={player.id}
        style={[
          styles.playerCard,
          location === 'field' ? styles.fieldCard : styles.benchCard,
          isGoalie && styles.goalieCard,
          isNext && styles.nextSubCard,
          hasLeft && styles.leftGameCard,
          player.id === swapSourceId && styles.swapSourceCard,
        ]}
        onPress={() => handlePlayerPress(player.id)}
      >
        <View style={styles.playerInfo}>
          <Text style={[styles.playerName, hasLeft && styles.leftGameText]}>
            {isGoalie && '🥅 '}
            {player.name}
            {isNext && (location === 'field' ? ' ↓' : ' ↑')}
            {player.id === nextGoalieId && ' → 🥅'}
            {hasLeft && ' (Left)'}
          </Text>
          <Text style={styles.playerTime}>
            {formatDetailedDuration(player.currentGameSeconds)}
            {compactStats(player) ? `   ${compactStats(player)}` : ''}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  // One player on the pitch; null is an open spot (or an empty goal)
  const renderChip = (player: Player | undefined, key: string, slotIndex: number | null) => {
    if (!player) {
      return (
        <TouchableOpacity
          key={key}
          style={[styles.chip, styles.chipOpen]}
          disabled={!swapSourceId}
          onPress={() => moveToOpenSpot(slotIndex)}
        >
          <Text style={styles.chipOpenText}>
            {swapSourceId ? 'Move here' : slotIndex === null ? 'No goalie' : 'Open'}
          </Text>
        </TouchableOpacity>
      );
    }
    const isOut = isNextSubPlayer(player.id, 'field');
    const stats = compactStats(player);
    return (
      <TouchableOpacity
        key={key}
        style={[
          styles.chip,
          slotIndex === null && styles.chipGoalie,
          isOut && styles.chipOut,
          player.id === swapSourceId && styles.chipSwapSource,
        ]}
        onPress={() => handlePlayerPress(player.id)}
      >
        <Text style={styles.chipName} numberOfLines={1}>
          {player.name}
        </Text>
        <Text style={styles.chipDetail} numberOfLines={1}>
          {isOut ? '↓ ' : ''}
          {player.id === nextGoalieId ? '→🥅 ' : ''}
          {formatTime(player.currentGameSeconds)}
          {stats ? ` ${stats}` : ''}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderGoalieRow = (player: Player | undefined) => {
    const id = player?.id ?? null;
    const selected = draftGoalieId === id;
    return (
      <TouchableOpacity
        key={id ?? 'keep'}
        style={styles.checkRow}
        onPress={() => setDraftGoalieId(id)}
      >
        <Radio selected={selected} />
        <Text style={styles.checkName} numberOfLines={1}>
          {player ? player.name : goalie ? `Keep ${goalie.name}` : 'No goalie'}
          {player?.noGoalie ? ' (never goalie)' : ''}
        </Text>
        {player && (
          <Text style={styles.checkTime}>
            🥅 {formatTime(player.currentGameGoalieSeconds || 0)}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  const renderDraftRow = (
    player: Player,
    ids: string[],
    setIds: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const checked = ids.includes(player.id);
    return (
      <TouchableOpacity
        key={player.id}
        style={styles.checkRow}
        onPress={() => toggleDraftId(setIds, player.id)}
      >
        <Checkbox checked={checked} />
        <Text style={styles.checkName} numberOfLines={1}>{player.name}</Text>
        <Text style={styles.checkTime}>{formatTime(player.currentGameSeconds)}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, hasTimerExpired && styles.expiredContainer]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerText}>
          {fieldPlayers.length} on field · {benchPlayers.length} on bench
        </Text>
        <Text style={styles.headerText}>Game {formatTime(elapsedSeconds)}</Text>
      </View>

      {/* Timer */}
      <View style={[styles.timerContainer, hasTimerExpired && styles.timerExpired]}>
        <Text style={[styles.timerLabel, hasTimerExpired && styles.timerLabelExpired]}>
          {hasTimerExpired ? 'Sub due' : 'Next sub in'}
        </Text>
        <Text style={[styles.timerText, hasTimerExpired && styles.timerTextExpired]}>
          {formatTime(timerSeconds)}
        </Text>
        <View style={styles.timerButtons}>
          <TouchableOpacity
            style={[styles.timerButton, isTimerRunning ? styles.timerButtonTonal : styles.timerButtonPrimary]}
            onPress={handleStartStop}
          >
            <Text style={[styles.timerButtonText, isTimerRunning && styles.timerButtonTextTonal]}>
              {isTimerRunning ? 'Pause' : hasStarted ? 'Resume' : 'Start'}
            </Text>
          </TouchableOpacity>
          {hasStarted && (
            <TouchableOpacity style={[styles.timerButton, styles.timerButtonInk]} onPress={handleSubNow}>
              <Text style={styles.timerButtonText}>Sub Now</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[styles.timerButton, styles.timerButtonGhost]} onPress={handleReset}>
            <Text style={[styles.timerButtonText, styles.timerButtonTextGhost]}>Reset</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.intervalLink} onPress={openIntervalModal}>
          <Text style={styles.intervalLinkText}>Every {subIntervalMinutes} min · Change</Text>
        </TouchableOpacity>
      </View>

      {swapSource && (
        <View style={styles.swapBanner}>
          <Text style={styles.swapBannerText} numberOfLines={2}>
            Tap a player or open spot to swap with {swapSource.name}
          </Text>
          <TouchableOpacity onPress={() => setSwapSourceId(null)}>
            <Text style={styles.swapBannerCancel}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView style={styles.scrollContent}>
        {/* Field Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>ON FIELD</Text>
            <TouchableOpacity onPress={openFormationModal}>
              <Text style={styles.formationLink}>
                {formation ? formatFormation(formation) : 'List'} ✎
              </Text>
            </TouchableOpacity>
          </View>
          {formation ? (
            <>
              <View style={styles.pitch}>
                {/* Mown stripes, then the lines */}
                <View style={styles.pitchStripes} pointerEvents="none">
                  {[0, 1, 2, 3, 4, 5].map(i => (
                    <View key={i} style={[styles.pitchStripe, i % 2 === 1 && styles.pitchStripeAlt]} />
                  ))}
                </View>
                <View style={styles.pitchCenterCircle} />
                <Text style={styles.pitchDirection}>↑ attacking</Text>
                {[...slotLines].reverse().map((indexes, line) => (
                  <View key={line} style={styles.pitchRow}>
                    {indexes.map(i => renderChip(playerById(slotIds[i]), `slot-${i}`, i))}
                  </View>
                ))}
                {hasGoalie ? (
                  <View style={styles.pitchBox}>{renderChip(goalie, 'goalie', null)}</View>
                ) : (
                  <View style={styles.pitchGoalLine} />
                )}
              </View>
              {extraOutfield.length > 0 && (
                <>
                  <Text style={styles.extraTitle}>EXTRA ON FIELD (no spot in {formatFormation(formation)})</Text>
                  <View style={styles.extraRow}>
                    {extraOutfield.map(p => (
                      <View key={p.id} style={styles.extraChipWrap}>
                        {renderChip(p, `extra-${p.id}`, -1)}
                      </View>
                    ))}
                  </View>
                </>
              )}
            </>
          ) : (
            <>
              {hasGoalie && !goalie && (
                <TouchableOpacity
                  style={[styles.playerCard, styles.absentCard]}
                  disabled={!swapSourceId}
                  onPress={() => moveToOpenSpot(null)}
                >
                  <Text style={styles.playerTime}>
                    🥅 {swapSourceId ? 'Tap to put in goal' : 'No goalie. Tap a player › Put in goal now'}
                  </Text>
                </TouchableOpacity>
              )}
              {goalie && renderPlayerCard(goalie, 'field')}
              {fieldPlayers.filter(p => p.id !== goalieId).map(player => renderPlayerCard(player, 'field'))}
            </>
          )}
        </View>

        {/* Next Sub Indicator (tap to edit) */}
        {(activeBench.length > 0 || nextSubOverride || hasGoalie) && (
          <TouchableOpacity style={styles.subIndicator} onPress={openNextSubEditor}>
            <View style={styles.subIndicatorHeader}>
              <Text style={styles.subIndicatorTitle}>Next sub</Text>
              <Text style={styles.subIndicatorEdit}>
                {nextSubOverride ? 'Custom · Edit ›' : 'Edit ›'}
              </Text>
            </View>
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
            {nextSubIn.length === 0 && nextSubOut.length === 0 && !nextGoalie && (
              <Text style={styles.subIndicatorText}>No changes</Text>
            )}
            {hasGoalie && (
              <Text style={styles.subIndicatorText}>
                🥅 Goalie:{' '}
                {nextGoalie
                  ? `${goalie?.name ?? 'none'} → ${nextGoalie.name}`
                  : goalie
                    ? `${goalie.name} stays${
                        nextGoalieId === undefined && subsUntilGoalieChange > 1
                          ? ` (change in ${subsUntilGoalieChange} subs)`
                          : ''
                      }`
                    : 'none'}
              </Text>
            )}
          </TouchableOpacity>
        )}

        {/* Bench Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>ON BENCH</Text>
          {benchPlayers.length === 0 ? (
            <Text style={styles.emptyText}>No players on bench</Text>
          ) : (
            benchPlayers.map(player => renderPlayerCard(player, 'bench'))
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

      {/* Sub Interval Modal */}
      <Modal
        visible={isIntervalModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsIntervalModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Minutes Between Subs</Text>
            <View style={styles.numberInputContainer}>
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(intervalInput) || 0;
                  if (current > 1) setIntervalInput(String(current - 1));
                }}
              >
                <Text style={styles.arrowText}>−</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.numberInput}
                keyboardType="number-pad"
                value={intervalInput}
                onChangeText={setIntervalInput}
              />
              <TouchableOpacity
                style={styles.arrowButton}
                onPress={() => {
                  const current = parseInt(intervalInput) || 0;
                  setIntervalInput(String(current + 1));
                }}
              >
                <Text style={styles.arrowText}>+</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalCancelButton]}
                onPress={() => setIsIntervalModalVisible(false)}
              >
                <Text style={styles.statCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalSaveButton]}
                onPress={handleSaveInterval}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Player Menu Modal. A Modal is used instead of Alert because Android
          alerts only support three buttons. */}
      <Modal
        visible={menuPlayer !== undefined}
        transparent={true}
        animationType="fade"
        onRequestClose={closePlayerMenu}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          // Only the quick menu closes on a backdrop tap, so stat edits aren't lost
          onPress={menuMode === 'actions' ? closePlayerMenu : undefined}
        >
          {/* Claim touches so taps inside the card don't hit the dismiss overlay */}
          <View style={[styles.modalContent, styles.menuContent]} onStartShouldSetResponder={() => true}>
            {menuPlayer && menuMode === 'actions' && (
              <>
                <Text style={styles.menuTitle}>{menuPlayer.name}</Text>
                <Text style={styles.menuSubtitle}>
                  {menuHasLeft ? 'Left game' : menuIsGoalie ? 'In goal' : menuOnField ? 'On field' : 'On bench'}
                  {' · '}{formatTime(menuPlayer.currentGameSeconds)} played
                  {(menuPlayer.currentGameGoalieSeconds || 0) > 0 &&
                    ` · 🥅 ${formatTime(menuPlayer.currentGameGoalieSeconds || 0)}`}
                </Text>

                <View style={styles.statRow}>
                  {STAT_OPTIONS.map(option => (
                    <TouchableOpacity
                      key={option.key}
                      style={styles.statQuickButton}
                      onPress={() => recordStat(option.key)}
                    >
                      <Text style={styles.statQuickIcon}>{option.icon}</Text>
                      <Text style={styles.statQuickLabel}>{option.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity style={styles.menuRow} onPress={() => openStatEditor(menuPlayer)}>
                  <Text style={styles.menuRowText}>✎  Edit stats & time</Text>
                </TouchableOpacity>
                {!menuHasLeft && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => startSwap(menuPlayer.id)}>
                    <Text style={styles.menuRowText}>⇄  Swap with…</Text>
                  </TouchableOpacity>
                )}
                {!menuHasLeft && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => movePlayerNow(menuPlayer.id)}>
                    <Text style={styles.menuRowText}>
                      {menuOnField ? '↓  Move to bench now' : '↑  Move to field now'}
                    </Text>
                  </TouchableOpacity>
                )}
                {!menuHasLeft && !menuIsGoalie && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => toggleSubNext(menuPlayer.id)}>
                    <Text style={styles.menuRowText}>
                      ⇅  {menuOnField ? 'Sub off next' : 'Sub on next'}
                    </Text>
                    <Checkbox checked={menuSubNext} />
                  </TouchableOpacity>
                )}
                {hasGoalie && !menuHasLeft && menuIsGoalie && (
                  <TouchableOpacity style={styles.menuRow} onPress={changeGoalieNow}>
                    <Text style={styles.menuRowText}>🥅  Change goalie now</Text>
                  </TouchableOpacity>
                )}
                {hasGoalie && !menuHasLeft && !menuIsGoalie && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => putInGoalNow(menuPlayer.id)}>
                    <Text style={styles.menuRowText}>🥅  Put in goal now</Text>
                  </TouchableOpacity>
                )}
                {hasGoalie && !menuHasLeft && !menuIsGoalie && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => toggleGoalieNext(menuPlayer.id)}>
                    <Text style={styles.menuRowText}>🥅  Goalie at next sub</Text>
                    <Checkbox checked={nextGoalieId === menuPlayer.id} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.menuRow} onPress={() => toggleLeftGame(menuPlayer.id)}>
                  <Text style={[styles.menuRowText, !menuHasLeft && styles.menuDestructiveText]}>
                    {menuHasLeft ? '↩  Add back to game' : '✕  Left game'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.statCancelButton} onPress={closePlayerMenu}>
                  <Text style={styles.statCancelText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}

            {menuPlayer && menuMode === 'edit' && statDraft && (
              <>
                <Text style={styles.menuTitle}>Edit {menuPlayer.name}</Text>
                <Text style={styles.menuSubtitle}>This game only</Text>

                {STAT_OPTIONS.map(option => (
                  <View key={option.key} style={styles.editRow}>
                    <Text style={styles.editLabel}>{option.icon}  {option.pluralLabel}</Text>
                    <TouchableOpacity
                      style={styles.stepButton}
                      onPress={() => adjustDraftStat(option.key, -1)}
                    >
                      <Text style={styles.stepButtonText}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.stepValue}>{statDraft.stats[option.key]}</Text>
                    <TouchableOpacity
                      style={styles.stepButton}
                      onPress={() => adjustDraftStat(option.key, 1)}
                    >
                      <Text style={styles.stepButtonText}>+</Text>
                    </TouchableOpacity>
                  </View>
                ))}

                <View style={styles.editRow}>
                  <Text style={styles.editLabel}>⏱  Time played</Text>
                  <TextInput
                    style={styles.timeInput}
                    keyboardType="number-pad"
                    selectTextOnFocus={true}
                    value={statDraft.minutes}
                    onChangeText={v => setStatDraft(prev => prev && { ...prev, minutes: v })}
                  />
                  <Text style={styles.timeColon}>:</Text>
                  <TextInput
                    style={styles.timeInput}
                    keyboardType="number-pad"
                    selectTextOnFocus={true}
                    maxLength={2}
                    value={statDraft.seconds}
                    onChangeText={v => setStatDraft(prev => prev && { ...prev, seconds: v })}
                  />
                </View>
                <Text style={styles.timeHint}>min : sec</Text>

                <View style={styles.modalButtons}>
                  <TouchableOpacity
                    style={[styles.modalButton, styles.modalCancelButton]}
                    onPress={closePlayerMenu}
                  >
                    <Text style={styles.statCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalButton, styles.modalSaveButton]}
                    onPress={saveStatEdits}
                  >
                    <Text style={styles.modalSaveText}>Save</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Next Sub Editor Modal */}
      <Modal
        visible={isNextSubEditorVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsNextSubEditorVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.menuContent, styles.editorContent]}>
            <Text style={styles.menuTitle}>Edit Next Sub</Text>
            <ScrollView style={styles.editorList}>
              {hasGoalie && (
                <>
                  <Text style={styles.editorSectionTitle}>GOALIE</Text>
                  {renderGoalieRow(undefined)}
                  {[...activeField, ...activeBench]
                    .filter(p => p.id !== goalieId)
                    .map(player => renderGoalieRow(player))}
                </>
              )}
              <Text style={styles.editorSectionTitle}>COMING OFF</Text>
              {draftOffList.map(player => renderDraftRow(player, draftOutIds, setDraftOutIds))}
              <Text style={styles.editorSectionTitle}>GOING ON</Text>
              {draftOnList.length === 0 ? (
                <Text style={styles.emptyText}>No players on bench</Text>
              ) : (
                draftOnList.map(player => renderDraftRow(player, draftInIds, setDraftInIds))
              )}
            </ScrollView>
            <Text
              style={[
                styles.editorSummary,
                draftFieldCount !== config.fieldPlayerCount && styles.editorSummaryWarning,
              ]}
            >
              {draftFieldCount} on field after the sub (of {config.fieldPlayerCount})
            </Text>
            <View style={styles.editorButtons}>
              <TouchableOpacity onPress={resetNextSub}>
                <Text style={styles.resetLinkText}>Reset to suggested</Text>
              </TouchableOpacity>
              <View style={styles.editorButtonGroup}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.modalCancelButton, styles.editorButton]}
                  onPress={() => setIsNextSubEditorVisible(false)}
                >
                  <Text style={styles.statCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalButton, styles.modalSaveButton, styles.editorButton]}
                  onPress={saveNextSub}
                >
                  <Text style={styles.modalSaveText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Formation Modal */}
      <Modal
        visible={isFormationModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsFormationModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.menuContent]}>
            <Text style={styles.modalTitle}>Field Layout</Text>
            <FormationPicker
              outfieldCount={config.fieldPlayerCount - (hasGoalie ? 1 : 0)}
              formation={draftFormation}
              onChange={setDraftFormation}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalCancelButton]}
                onPress={() => setIsFormationModalVisible(false)}
              >
                <Text style={styles.statCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalSaveButton]}
                onPress={saveFormation}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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
    backgroundColor: colors.backgroundGray,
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
  // Continues the dark nav header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: colors.primaryDark,
  },
  headerText: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  timerContainer: {
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    ...shadow.card,
  },
  timerExpired: {
    backgroundColor: colors.expiredLight,
    borderBottomColor: colors.expired,
  },
  timerLabel: {
    ...type.overline,
  },
  timerLabelExpired: {
    color: colors.expired,
  },
  timerText: {
    fontSize: 64,
    fontWeight: '300',
    letterSpacing: -1,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    marginBottom: 10,
  },
  timerTextExpired: {
    color: colors.expired,
    fontWeight: '500',
  },
  timerButtons: {
    flexDirection: 'row',
    gap: 8,
    alignSelf: 'stretch',
  },
  timerButton: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  timerButtonPrimary: {
    backgroundColor: colors.primary,
  },
  timerButtonTonal: {
    backgroundColor: colors.primaryTint,
  },
  timerButtonInk: {
    backgroundColor: colors.ink,
  },
  timerButtonGhost: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  timerButtonText: {
    ...type.button,
    fontSize: 15,
    color: colors.textLight,
  },
  timerButtonTextTonal: {
    color: colors.primary,
  },
  timerButtonTextGhost: {
    color: colors.textSecondary,
  },
  intervalLink: {
    marginTop: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  intervalLinkText: {
    fontSize: 13,
    color: colors.primary,
    fontWeight: '600',
  },
  scrollContent: {
    flex: 1,
  },
  section: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 4,
  },
  sectionTitle: {
    ...type.overline,
    marginBottom: 10,
    marginLeft: 4,
  },
  playerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    marginBottom: 8,
    backgroundColor: colors.card,
    ...shadow.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 4,
  },
  fieldCard: {
    borderLeftColor: colors.primaryLight,
  },
  benchCard: {
    borderLeftColor: colors.border,
  },
  goalieCard: {
    backgroundColor: colors.goalie,
    borderLeftColor: colors.goalieAccent,
  },
  nextSubCard: {
    backgroundColor: colors.nextSub,
    borderColor: colors.warning,
    borderLeftColor: colors.warning,
  },
  swapSourceCard: {
    borderWidth: 2,
    borderLeftWidth: 4,
    borderColor: colors.info,
    borderLeftColor: colors.info,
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
  // Dark panel so the upcoming change stands apart from the player lists
  subIndicator: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: colors.ink,
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 2,
    borderRadius: radius.lg,
    ...shadow.raised,
  },
  subIndicatorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  subIndicatorTitle: {
    ...type.overline,
    color: 'rgba(255, 255, 255, 0.6)',
  },
  subIndicatorEdit: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8FD3AE',
  },
  subIndicatorText: {
    fontSize: 15,
    color: colors.textLight,
    marginTop: 3,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textMuted,
    fontStyle: 'italic',
    marginLeft: 4,
  },
  endGameButton: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.error,
    paddingVertical: 14,
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  endGameButtonText: {
    ...type.button,
    color: colors.error,
  },
  leftGameCard: {
    opacity: 0.55,
    backgroundColor: colors.backgroundGray,
    borderLeftColor: colors.border,
  },
  leftGameText: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  absentSubtext: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 10,
    marginTop: -6,
    marginLeft: 4,
  },
  absentCard: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderLeftWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    shadowOpacity: 0,
    elevation: 0,
  },
  addButton: {
    backgroundColor: colors.primaryTint,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  addButtonText: {
    fontSize: 22,
    color: colors.primary,
    fontWeight: '500',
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
    textAlign: 'center',
  },
  numberInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  numberInput: {
    flex: 1,
    minWidth: 0,
    height: 60,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    fontSize: 30,
    textAlign: 'center',
    backgroundColor: colors.backgroundGray,
    color: colors.text,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  arrowButton: {
    backgroundColor: colors.primaryTint,
    width: 60,
    height: 60,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    color: colors.primary,
    fontSize: 28,
    fontWeight: '500',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 20,
  },
  modalButton: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: radius.md,
  },
  modalCancelButton: {
    backgroundColor: colors.backgroundGray,
  },
  modalSaveButton: {
    backgroundColor: colors.primary,
  },
  modalSaveText: {
    ...type.button,
    fontSize: 15,
    color: colors.textLight,
  },
  statCancelButton: {
    backgroundColor: colors.backgroundGray,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
    marginTop: 8,
  },
  statCancelText: {
    ...type.button,
    fontSize: 15,
    color: colors.text,
  },
  menuContent: {
    width: '90%',
    padding: 20,
  },
  menuTitle: {
    ...type.title,
    textAlign: 'center',
  },
  menuSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 3,
    marginBottom: 16,
  },
  statRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  statQuickButton: {
    flex: 1,
    backgroundColor: colors.primaryTint,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  statQuickIcon: {
    fontSize: 24,
  },
  statQuickLabel: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  menuRowText: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  menuDestructiveText: {
    color: colors.error,
  },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
  },
  editLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  stepButton: {
    backgroundColor: colors.primaryTint,
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonText: {
    color: colors.primary,
    fontSize: 22,
    fontWeight: '600',
  },
  stepValue: {
    width: 32,
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  timeInput: {
    width: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 8,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    color: colors.text,
    backgroundColor: colors.backgroundGray,
    fontVariant: ['tabular-nums'],
  },
  timeColon: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
  timeHint: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'right',
    marginRight: 16,
  },
  editorContent: {
    maxHeight: '85%',
  },
  editorList: {
    flexGrow: 0,
    marginTop: 8,
  },
  editorSectionTitle: {
    ...type.overline,
    marginTop: 14,
    marginBottom: 4,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
  },
  checkName: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  checkTime: {
    fontSize: 13,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  editorSummary: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  editorSummaryWarning: {
    color: colors.error,
  },
  // Reset link on its own line so the buttons get full width on narrow phones
  editorButtons: {
    marginTop: 12,
    gap: 12,
  },
  editorButtonGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  editorButton: {
    flex: 1,
    alignItems: 'center',
  },
  resetLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'center',
    paddingVertical: 4,
  },
  swapBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: colors.info,
  },
  swapBannerText: {
    flex: 1,
    color: colors.textLight,
    fontSize: 14,
    fontWeight: '600',
  },
  swapBannerCancel: {
    color: colors.textLight,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitleInline: {
    marginBottom: 0,
  },
  formationLink: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    backgroundColor: colors.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  pitch: {
    backgroundColor: colors.pitch,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.pitchLine,
    paddingTop: 34,
    paddingHorizontal: 4,
    overflow: 'hidden',
    ...shadow.raised,
  },
  pitchStripes: {
    ...StyleSheet.absoluteFillObject,
  },
  pitchStripe: {
    flex: 1,
    backgroundColor: colors.pitch,
  },
  pitchStripeAlt: {
    backgroundColor: colors.pitchStripe,
  },
  // Half of the center circle, peeking down from the halfway line at the top
  pitchCenterCircle: {
    position: 'absolute',
    top: -46,
    alignSelf: 'center',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    borderColor: colors.pitchLine,
  },
  pitchDirection: {
    position: 'absolute',
    top: 5,
    left: 10,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.pitchLine,
  },
  pitchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginVertical: 7,
  },
  pitchBox: {
    alignSelf: 'center',
    width: '55%',
    marginTop: 8,
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 6,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: colors.pitchLine,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  pitchGoalLine: {
    height: 12,
  },
  chip: {
    flex: 1,
    maxWidth: 120,
    marginHorizontal: 4,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    ...shadow.raised,
  },
  chipGoalie: {
    backgroundColor: colors.goalie,
    borderColor: colors.goalieAccent,
  },
  chipOut: {
    borderColor: colors.warning,
    backgroundColor: colors.nextSub,
  },
  chipSwapSource: {
    borderColor: colors.info,
  },
  chipOpen: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: colors.pitchLine,
    borderStyle: 'dashed',
    justifyContent: 'center',
    shadowOpacity: 0,
    elevation: 0,
  },
  chipOpenText: {
    color: colors.textLight,
    fontSize: 13,
    fontWeight: '600',
  },
  chipName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  chipDetail: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  extraTitle: {
    ...type.overline,
    fontSize: 11,
    marginTop: 14,
    marginBottom: 8,
    marginLeft: 4,
  },
  extraRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  extraChipWrap: {
    width: '33%',
    flexDirection: 'row',
    marginBottom: 8,
  },
});
