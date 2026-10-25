import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../constants/colors';
import { radius } from '../constants/theme';
import {
  LINE_NAMES,
  defaultFormation,
  formationPresets,
  formatFormation,
  formationSize,
} from '../utils/formation';

interface FormationPickerProps {
  outfieldCount: number;             // Field players not counting the goalie
  formation: number[] | undefined;   // undefined = simple list
  onChange: (formation: number[] | undefined) => void;
}

/** Simple list vs. a three-line formation, with presets and per-line steppers */
export function FormationPicker({ outfieldCount, formation, onChange }: FormationPickerProps) {
  const total = formation ? formationSize(formation) : 0;

  function adjustLine(line: number, delta: number) {
    if (!formation) return;
    const next = [...formation];
    next[line] = Math.max(0, next[line] + delta);
    onChange(next);
  }

  return (
    <View>
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeButton, !formation && styles.modeButtonSelected]}
          onPress={() => onChange(undefined)}
        >
          <Text style={[styles.modeText, !formation && styles.modeTextSelected]}>Simple list</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeButton, !!formation && styles.modeButtonSelected]}
          onPress={() => !formation && onChange(defaultFormation(outfieldCount))}
        >
          <Text style={[styles.modeText, !!formation && styles.modeTextSelected]}>Formation</Text>
        </TouchableOpacity>
      </View>

      {formation && (
        <>
          <View style={styles.presetRow}>
            {formationPresets(outfieldCount).map(preset => {
              const selected = formatFormation(preset) === formatFormation(formation);
              return (
                <TouchableOpacity
                  key={formatFormation(preset)}
                  style={[styles.presetChip, selected && styles.presetChipSelected]}
                  onPress={() => onChange(preset)}
                >
                  <Text style={[styles.presetText, selected && styles.presetTextSelected]}>
                    {formatFormation(preset)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Front line on top, the way it looks on the field */}
          {[2, 1, 0].map(line => (
            <View key={line} style={styles.lineRow}>
              <Text style={styles.lineLabel}>{LINE_NAMES[line]}</Text>
              <TouchableOpacity style={styles.stepButton} onPress={() => adjustLine(line, -1)}>
                <Text style={styles.stepText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.lineValue}>{formation[line]}</Text>
              <TouchableOpacity style={styles.stepButton} onPress={() => adjustLine(line, 1)}>
                <Text style={styles.stepText}>+</Text>
              </TouchableOpacity>
            </View>
          ))}
          <Text style={[styles.total, total !== outfieldCount && styles.totalWarning]}>
            {formatFormation(formation)} · {total} of {outfieldCount} outfield players
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  modeButtonSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.field,
  },
  modeText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modeTextSelected: {
    color: colors.primary,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    marginBottom: 4,
  },
  presetChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  presetChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  presetText: {
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  presetTextSelected: {
    color: colors.textLight,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  lineLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  stepButton: {
    backgroundColor: colors.primaryTint,
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: '600',
  },
  lineValue: {
    width: 28,
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },
  total: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  totalWarning: {
    color: colors.error,
  },
});
