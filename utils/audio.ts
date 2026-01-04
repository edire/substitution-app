import { Audio } from 'expo-av';

let beepSound: Audio.Sound | null = null;

/**
 * Load the beep sound file
 * Should be called when app starts
 */
export async function loadBeepSound(): Promise<void> {
  try {
    // Set audio mode to allow playback
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
    });

    // For now, we'll use a tone generator or simple beep
    // In production, you would load an actual sound file:
    // const { sound } = await Audio.Sound.createAsync(
    //   require('../assets/sounds/beep.mp3')
    // );

    // For now, we'll create a simple tone using the Audio API
    // We'll skip loading for now since we don't have a sound file yet
    console.log('Audio system initialized');
  } catch (error) {
    console.error('Failed to load beep sound:', error);
  }
}

/**
 * Play the beep sound
 * Call this when timer expires
 */
export async function playBeepSound(): Promise<void> {
  try {
    // Create a simple notification sound
    const { sound } = await Audio.Sound.createAsync(
      // Using a built-in system sound as placeholder
      // In production, use: require('../assets/sounds/beep.mp3')
      { uri: 'https://www.soundjay.com/misc/sounds/bell-ringing-05.mp3' },
      { shouldPlay: true }
    );

    // Play the sound
    await sound.playAsync();

    // Unload after playing
    setTimeout(async () => {
      await sound.unloadAsync();
    }, 1000);
  } catch (error) {
    console.error('Failed to play beep sound:', error);
    // Fallback: vibrate if sound fails
    // You could import { Vibration } from 'react-native' and use Vibration.vibrate(500);
  }
}

/**
 * Unload audio resources
 * Call when cleaning up
 */
export async function unloadBeepSound(): Promise<void> {
  try {
    if (beepSound) {
      await beepSound.unloadAsync();
      beepSound = null;
    }
  } catch (error) {
    console.error('Failed to unload beep sound:', error);
  }
}
