import AsyncStorage from '@react-native-async-storage/async-storage';
import { Team } from '../types';

const TEAMS_STORAGE_KEY = '@substitution_app:teams';

/**
 * Save teams array to AsyncStorage
 */
export async function saveTeams(teams: Team[]): Promise<void> {
  try {
    const jsonValue = JSON.stringify(teams);
    await AsyncStorage.setItem(TEAMS_STORAGE_KEY, jsonValue);
  } catch (error) {
    console.error('Failed to save teams:', error);
    throw new Error('Failed to save teams. Please try again.');
  }
}

/**
 * Load teams array from AsyncStorage
 */
export async function loadTeams(): Promise<Team[]> {
  try {
    const jsonValue = await AsyncStorage.getItem(TEAMS_STORAGE_KEY);
    return jsonValue != null ? JSON.parse(jsonValue) : [];
  } catch (error) {
    console.error('Failed to load teams:', error);
    return [];
  }
}

/**
 * Clear all stored data (for testing/debugging)
 */
export async function clearAllData(): Promise<void> {
  try {
    await AsyncStorage.removeItem(TEAMS_STORAGE_KEY);
  } catch (error) {
    console.error('Failed to clear data:', error);
    throw new Error('Failed to clear data.');
  }
}
