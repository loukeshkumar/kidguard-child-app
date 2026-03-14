import { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { pairDevice, logActivity } from '../services/api';
import { RulesEngine } from '../../RulesEngine';
import { setupNotifications } from '../services/notificationService';
import { registerBackgroundSync } from '../services/backgroundSync';
import { startLocationTracking } from '../services/locationService';
import { enforceAppInternetRules } from '../services/vpnService';
import type { RootStackParamList } from '../../App';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Pair'>;

export default function PairScreen() {
  const nav = useNavigation<Nav>();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  async function handlePair() {
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length !== 6) {
      Alert.alert('Invalid code', 'Please enter the 6-character code shown in the parent app.');
      return;
    }

    setLoading(true);
    try {
      const { token } = await pairDevice(trimmed);
      await SecureStore.setItemAsync('device_token', token);
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? err?.message ?? 'Unknown error';
      Alert.alert('Pairing failed', msg);
      setLoading(false);
      return;
    }
    // Post-pairing setup — failures here must not block navigation
    try { await RulesEngine.load(); } catch {}
    try { await setupNotifications(); } catch {}
    try { await registerBackgroundSync(); } catch {}
    try { await enforceAppInternetRules(); } catch {}
    try { await startLocationTracking(); } catch {}
    try { await logActivity('device_online', { platform: 'android', event: 'paired' }); } catch {}
    setLoading(false);
    nav.replace('Home');
  }

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.card}>
        <Text style={s.logo}>KidGuard</Text>
        <Text style={s.title}>Pair this device</Text>
        <Text style={s.subtitle}>
          Ask a parent to open the dashboard and share the 6-character pairing code.
        </Text>

        <TextInput
          style={s.input}
          value={code}
          onChangeText={setCode}
          placeholder="ABC123"
          placeholderTextColor="#94A3B8"
          maxLength={6}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
        />

        <TouchableOpacity style={[s.btn, loading && s.btnDisabled]} onPress={handlePair} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Pair device</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F1F5F9', justifyContent: 'center', paddingHorizontal: 24 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 28,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  logo: { fontSize: 13, fontWeight: '700', color: '#6366F1', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 16 },
  title: { fontSize: 24, fontWeight: '700', color: '#1E293B', marginBottom: 8 },
  subtitle: { fontSize: 14, color: '#64748B', lineHeight: 20, marginBottom: 28 },
  input: {
    borderWidth: 2,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 8,
    color: '#1E293B',
    textAlign: 'center',
    marginBottom: 20,
  },
  btn: {
    backgroundColor: '#6366F1',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
