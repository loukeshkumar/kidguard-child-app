import { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as SecureStore from 'expo-secure-store';

import PairScreen from './src/screens/PairScreen';
import HomeScreen from './src/screens/HomeScreen';
import { setupNotifications } from './src/services/notificationService';
import { registerBackgroundSync } from './src/services/backgroundSync';
import { RulesEngine } from './RulesEngine';
import { enforceAppInternetRules } from './src/services/vpnService';
import { startLocationTracking } from './src/services/locationService';
import { logActivity } from './src/services/api';

export type RootStackParamList = {
  Pair: undefined;
  Home: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [initialRoute, setInitialRoute] = useState<'Pair' | 'Home' | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const token = await SecureStore.getItemAsync('device_token');
        setInitialRoute(token ? 'Home' : 'Pair');

        if (token) {
          try { await RulesEngine.load(); } catch {}
          try { await setupNotifications(); } catch {}
          try { await registerBackgroundSync(); } catch {}
          try { await enforceAppInternetRules(); } catch {}
          try { await startLocationTracking(); } catch {}
          try { await logActivity('device_online', { platform: 'android' }); } catch {}
        }
      } catch {
        // Fallback: show Pair screen so app never crashes on startup
        setInitialRoute('Pair');
      }
    }
    init();
  }, []);

  if (!initialRoute) return null;

  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName={initialRoute} screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Pair" component={PairScreen} />
        <Stack.Screen name="Home" component={HomeScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
