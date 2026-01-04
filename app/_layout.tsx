import { Stack } from 'expo-router';
import { TeamProvider } from '../contexts/TeamContext';

export default function RootLayout() {
  return (
    <TeamProvider>
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: '#2E7D32',
          },
          headerTintColor: '#fff',
          headerTitleStyle: {
            fontWeight: 'bold',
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
