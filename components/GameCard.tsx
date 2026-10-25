import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../constants/colors';
import { radius, shadow, type } from '../constants/theme';
import { formatDuration } from '../utils/time';
import { GameRecord, PlayerGameStats } from '../types';

interface GameCardProps {
  game: GameRecord;
  canContinue: boolean;              // Only the most recent resumable game offers Continue
  onContinue: () => void;
  onEdit: () => void;
  onDelete?: () => void;             // Shown only where passed (Stats page)
  showPlayerBreakdown?: boolean;     // Full per-player list instead of top performers
}

export function GameCard({
  game,
  canContinue,
  onContinue,
  onEdit,
  onDelete,
  showPlayerBreakdown = false,
}: GameCardProps) {
  const summary = summarizeGame(game);
  const inProgress = !game.endedAt && !!game.resume;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.date}>{formatGameDate(game.date)}</Text>
        {inProgress && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>IN PROGRESS</Text>
          </View>
        )}
      </View>

      <Text style={styles.meta}>
        {summary.approximate ? '~' : ''}{Math.round(summary.durationSeconds / 60)} min · {summary.playedCount} played
      </Text>

      <View style={styles.totalsRow}>
        <Text style={styles.total}>⚽ {summary.goals}</Text>
        <Text style={styles.total}>👟 {summary.assists}</Text>
        <Text style={styles.total}>🧤 {summary.saves}</Text>
      </View>

      {showPlayerBreakdown ? (
        <View style={styles.breakdown}>
          {summary.played.map(ps => (
            <View key={ps.playerId} style={styles.breakdownRow}>
              <Text style={styles.breakdownName}>{ps.playerName}</Text>
              <Text style={styles.breakdownStats}>
                {formatDuration(ps.secondsPlayed)}
                {ps.goalieSeconds ? ` (🥅 ${Math.round(ps.goalieSeconds / 60)}m)` : ''}
                {formatPlayerStats(ps) ? `  ${formatPlayerStats(ps)}` : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        summary.topPerformers.length > 0 && (
          <Text style={styles.topPerformers} numberOfLines={1}>
            ⭐ {summary.topPerformers
              .map(ps => `${ps.playerName} ${formatPlayerStats(ps)}`)
              .join('  ·  ')}
          </Text>
        )
      )}

      <View style={styles.actions}>
        {canContinue && (
          <TouchableOpacity style={[styles.actionButton, styles.continueButton]} onPress={onContinue}>
            <Text style={styles.continueText}>▶  Continue</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={[styles.actionButton, styles.editButton]} onPress={onEdit}>
          <Text style={styles.editText}>Edit Stats</Text>
        </TouchableOpacity>
        {onDelete && (
          <TouchableOpacity style={styles.deleteButton} onPress={onDelete}>
            <Text style={styles.deleteText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

/** The most recent game that has a resume snapshot, if any; only it gets Continue. */
export function getContinuableGameId(games: GameRecord[]): string | undefined {
  const latest = [...games].sort((a, b) => b.date - a.date)[0];
  return latest?.resume ? latest.id : undefined;
}

function summarizeGame(game: GameRecord) {
  const played = game.playerStats.filter(
    ps => ps.secondsPlayed > 0 || ps.goalsScored > 0 || ps.assists > 0 || ps.saves > 0
  );
  const sum = (key: 'goalsScored' | 'assists' | 'saves') =>
    game.playerStats.reduce((total, ps) => total + (ps[key] || 0), 0);

  // Older records have no game clock; the longest-playing player is a close stand-in
  const elapsed = game.resume?.elapsedSeconds;
  const durationSeconds = elapsed ?? Math.max(0, ...game.playerStats.map(ps => ps.secondsPlayed));

  const topPerformers = played
    .filter(ps => ps.goalsScored + ps.assists + ps.saves > 0)
    .sort((a, b) => b.goalsScored - a.goalsScored || b.assists - a.assists || b.saves - a.saves)
    .slice(0, 2);

  return {
    played,
    playedCount: played.filter(ps => ps.secondsPlayed > 0).length,
    goals: sum('goalsScored'),
    assists: sum('assists'),
    saves: sum('saves'),
    durationSeconds,
    approximate: elapsed === undefined,
    topPerformers,
  };
}

function formatPlayerStats(ps: PlayerGameStats): string {
  return [
    ps.goalsScored > 0 && `${ps.goalsScored}⚽`,
    ps.assists > 0 && `${ps.assists}👟`,
    ps.saves > 0 && `${ps.saves}🧤`,
  ]
    .filter(Boolean)
    .join(' ');
}

function formatGameDate(timestamp: number): string {
  const date = new Date(timestamp);
  const day = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    padding: 16,
    borderRadius: radius.lg,
    marginBottom: 10,
    ...shadow.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  date: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  badge: {
    backgroundColor: colors.nextSub,
    borderWidth: 1,
    borderColor: colors.warning,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#8A6410',
  },
  meta: {
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 10,
  },
  totalsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  total: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    backgroundColor: colors.backgroundGray,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  topPerformers: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  breakdown: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  breakdownName: {
    fontSize: 14,
    color: colors.text,
    flex: 1,
  },
  breakdownStats: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  continueButton: {
    backgroundColor: colors.primary,
  },
  continueText: {
    ...type.button,
    fontSize: 14,
    color: colors.textLight,
  },
  editButton: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editText: {
    ...type.button,
    fontSize: 14,
    color: colors.text,
  },
  deleteButton: {
    paddingVertical: 11,
    paddingHorizontal: 15,
    borderRadius: radius.md,
    backgroundColor: colors.errorTint,
    alignItems: 'center',
  },
  deleteText: {
    ...type.button,
    fontSize: 14,
    color: colors.error,
  },
});
