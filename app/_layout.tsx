import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { TeamProvider } from '../contexts/TeamContext';
import { colors } from '../constants/colors';

export default function RootLayout() {
  return (
    <TeamProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.primaryDark,
          },
          headerShadowVisible: false,
          headerTintColor: colors.textLight,
          headerTitleStyle: {
            fontWeight: '600',
            fontSize: 18,
          },
          contentStyle: {
            backgroundColor: colors.backgroundGray,
          },
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: 'Soccer Sub Manager',
          }}
        />
        <Stack.Screen
          name="team/[teamId]"
          options={{
            title: 'Team',
          }}
        />
        <Stack.Screen
          name="game-setup/[teamId]"
          options={{
            title: 'Game Setup',
          }}
        />
        <Stack.Screen
          name="game/[teamId]"
          options={{
            title: 'Game',
            headerBackVisible: true,
          }}
        />
      </Stack>
    </TeamProvider>
  );
}
