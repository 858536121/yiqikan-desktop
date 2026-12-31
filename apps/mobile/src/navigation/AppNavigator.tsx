import { APP_BACKGROUND } from '../theme/colors';
import React from 'react';
import * as Network from 'expo-network';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import RoomScreen from '../screens/RoomScreen';
import { VoiceProvider } from '../services/voice-service';
import type { VoiceNetworkEvent } from '../services/native-voice-service';
import type { VoiceReconnectEvent } from '../services/voice-types';
import { socketService } from '../services/socket';
import { mobileTelemetry } from '../services/telemetry';

export type RootStackParamList = {
  Home: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

function subscribeVoiceNetwork(listener: (event: VoiceNetworkEvent) => void): () => void {
  let prevConnected: boolean | undefined;
  let prevType: Network.NetworkStateType | undefined;
  try {
    const subscription = Network.addNetworkStateListener(({ isConnected, isInternetReachable, type }) => {
      const connected = Boolean(isConnected) && isInternetReachable !== false;
      const typeChanged = prevType !== undefined && type !== undefined && type !== prevType;
      const recovered = prevConnected === false && connected;
      prevConnected = connected;
      prevType = type;
      if (connected && (recovered || typeChanged)) {
        listener({ connected: true, typeChanged });
      }
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

function reportVoiceReconnect(event: VoiceReconnectEvent) {
  void mobileTelemetry.track('voice:reconnect', {
    source: event.source,
    outcome: event.outcome,
    reason: event.reason,
    ...(typeof event.elapsedMs === 'number' ? { elapsedMs: event.elapsedMs } : {}),
    ...(typeof event.attempt === 'number' ? { reconnectCount: event.attempt } : {}),
  });
}

export default function AppNavigator() {
  return (
    <VoiceProvider
      openManagedVoice={socketService.openManagedVoice}
      onNetworkChange={subscribeVoiceNetwork}
      onVoiceReconnect={reportVoiceReconnect}
    >
      <Stack.Navigator
        initialRouteName="Home"
        screenOptions={{
          headerStyle: {
            backgroundColor: '#222',
          },
          headerTintColor: '#fff',
          headerTitleStyle: {
            fontWeight: 'bold',
          },
          contentStyle: {
            backgroundColor: APP_BACKGROUND,
          },
        }}
      >
        <Stack.Screen
          name="Home"
          component={RoomScreen}
          options={{ headerShown: false }}
        />
      </Stack.Navigator>
    </VoiceProvider>
  );
}
