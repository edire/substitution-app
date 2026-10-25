import { TextStyle, ViewStyle } from 'react-native';
import { colors } from './colors';

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
};

// Soft, low shadows; cards also get a hairline border so edges stay crisp on Android
export const shadow: Record<'card' | 'raised' | 'modal', ViewStyle> = {
  card: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  raised: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },
  modal: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
};

export const type: Record<'screenTitle' | 'title' | 'overline' | 'button', TextStyle> = {
  screenTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.4, color: colors.text },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  // Small uppercase section labels
  overline: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  button: { fontSize: 16, fontWeight: '600', letterSpacing: 0.2 },
};
