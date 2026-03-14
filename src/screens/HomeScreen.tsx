import { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  RefreshControl, Alert, Modal, Vibration,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { format } from 'date-fns';
import { RulesEngine, type Rules, type DayKey } from '../../RulesEngine';
import { syncRules, getUnreadMessages, markMessagesRead, logActivity } from '../services/api';
import { enforceAppInternetRules } from '../services/vpnService';
import type { RootStackParamList } from '../../App';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Home'>;

interface ParentMessage {
  id: string;
  message: string;
  sentAt: string;
}

export default function HomeScreen() {
  const nav = useNavigation<Nav>();
  const [rules, setRules] = useState<Rules | null>(RulesEngine.getRules());
  const [internetAllowed, setInternetAllowed] = useState(RulesEngine.isInternetAllowed());
  const [refreshing, setRefreshing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [messages, setMessages] = useState<ParentMessage[]>([]);
  const [showMessages, setShowMessages] = useState(false);

  const pollMessages = useCallback(async () => {
    try {
      const msgs = await getUnreadMessages();
      if (msgs.length > 0) {
        setMessages(msgs);
        setShowMessages(true);
        Vibration.vibrate([0, 400, 200, 400]);
      }
    } catch {
      // silent
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const updated = await syncRules();
      await RulesEngine.save(updated);
    } catch {}
    try {
      setRules(RulesEngine.getRules());
      setInternetAllowed(RulesEngine.isInternetAllowed());
      setLastSync(new Date());
    } catch {}
    try { await enforceAppInternetRules(); } catch {}
    try { await logActivity('rules_synced', {}); } catch {}
    setRefreshing(false);
  }, []);

  useEffect(() => {
    refresh();
    pollMessages();
    const tick = setInterval(() => setInternetAllowed(RulesEngine.isInternetAllowed()), 60_000);
    const msgPoll = setInterval(pollMessages, 2 * 60 * 1000); // every 2 min
    return () => { clearInterval(tick); clearInterval(msgPoll); };
  }, [refresh, pollMessages]);

  async function dismissMessages() {
    setShowMessages(false);
    await markMessagesRead();
    setMessages([]);
  }

  async function handleUnpair() {
    Alert.alert('Remove device', 'This will unpair the device. A parent must re-pair it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await SecureStore.deleteItemAsync('device_token');
          await SecureStore.deleteItemAsync('cached_rules');
          nav.replace('Pair');
        },
      },
    ]);
  }

  const today = format(new Date(), 'EEEE, MMMM d');
  const dayKey = format(new Date(), 'EEE').toLowerCase().slice(0, 3) as DayKey;
  const windows = rules?.internetSchedule[dayKey] ?? [];

  return (
    <>
      {/* Parent message modal */}
      <Modal visible={showMessages} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>📩 Message from Parent</Text>
            <ScrollView style={s.modalScroll} showsVerticalScrollIndicator={false}>
              {messages.map(m => (
                <View key={m.id} style={s.msgBubble}>
                  <Text style={s.msgText}>{m.message}</Text>
                  <Text style={s.msgTime}>{format(new Date(m.sentAt), 'MMM d, HH:mm')}</Text>
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity style={s.modalBtn} onPress={dismissMessages}>
              <Text style={s.modalBtnText}>OK, Got it!</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ScrollView
        style={s.root}
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#6366F1" />}
      >
        <Text style={s.logo}>KidGuard</Text>
        <Text style={s.date}>{today}</Text>

        {/* Internet status */}
        <View style={[s.banner, internetAllowed ? s.bannerGreen : s.bannerRed]}>
          <Text style={s.bannerIcon}>{internetAllowed ? '🌐' : '🚫'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.bannerTitle}>{internetAllowed ? 'Internet is ON' : 'Internet is OFF'}</Text>
            <Text style={s.bannerSub}>
              {internetAllowed
                ? 'You are within an allowed time window'
                : windows.length > 0
                ? `Allowed: ${windows.map(([a, b]: [string, string]) => `${a}–${b}`).join(', ')}`
                : 'No internet scheduled today'}
            </Text>
          </View>
        </View>

        {/* Location sharing status */}
        <View style={s.statusRow}>
          <View style={[s.statusPill, s.pillGreen]}>
            <Text style={s.pillText}>📍 Location sharing ON</Text>
          </View>
          <View style={[s.statusPill, s.pillBlue]}>
            <Text style={s.pillText}>🔒 KidGuard active</Text>
          </View>
        </View>

        {/* Active restrictions */}
        {rules && (
          <View style={s.card}>
            <Text style={s.cardTitle}>Active restrictions</Text>
            <Row label="Daily screen limit" value={rules.dailyLimitMins ? `${rules.dailyLimitMins} min` : 'No limit'} />
            <Row label="Blocked categories" value={rules.blockedCategories.length ? rules.blockedCategories.join(', ') : 'None'} />
            <Row label="Blocked domains" value={rules.blockedDomains.length ? `${rules.blockedDomains.length} domains` : 'None'} />
            <Row label="App rules" value={rules.appRules.length ? `${rules.appRules.length} rules` : 'None'} />
          </View>
        )}

        {/* App internet schedule (social apps) */}
        {rules && rules.appRules.filter(r => r.action === 'schedule').length > 0 && (
          <View style={s.card}>
            <Text style={s.cardTitle}>App internet schedule</Text>
            {rules.appRules.filter(r => r.action === 'schedule').map(r => {
              const allowed = RulesEngine.isAppInternetAllowed(r.packageName);
              return (
                <View key={r.packageName} style={s.appRow}>
                  <Text style={s.appLabel}>{r.label}</Text>
                  <View style={[s.badge, allowed ? s.badgeGreen : s.badgeRed]}>
                    <Text style={[s.badgeText, allowed ? s.badgeTextGreen : s.badgeTextRed]}>
                      {allowed ? 'ALLOWED NOW' : 'BLOCKED NOW'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Blocked apps */}
        {rules && rules.appRules.filter(r => r.action === 'block').length > 0 && (
          <View style={s.card}>
            <Text style={s.cardTitle}>Blocked apps</Text>
            {rules.appRules.filter(r => r.action === 'block').map(r => (
              <View key={r.packageName} style={s.appRow}>
                <Text style={s.appLabel}>{r.label}</Text>
                <View style={[s.badge, s.badgeRed]}>
                  <Text style={[s.badgeText, s.badgeTextRed]}>BLOCKED</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {lastSync && (
          <Text style={s.syncText}>Last synced: {format(lastSync, 'HH:mm:ss')}</Text>
        )}

        <TouchableOpacity style={s.unpairBtn} onPress={handleUnpair}>
          <Text style={s.unpairText}>Remove this device</Text>
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { padding: 20, paddingTop: 60 },
  logo: { fontSize: 13, fontWeight: '700', color: '#6366F1', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 4 },
  date: { fontSize: 22, fontWeight: '700', color: '#1E293B', marginBottom: 20 },

  banner: { borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  bannerGreen: { backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#86EFAC' },
  bannerRed: { backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5' },
  bannerIcon: { fontSize: 28 },
  bannerTitle: { fontWeight: '700', fontSize: 16, color: '#1E293B' },
  bannerSub: { fontSize: 12, color: '#64748B', marginTop: 2 },

  statusRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  statusPill: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center' },
  pillGreen: { backgroundColor: '#D1FAE5', borderWidth: 1, borderColor: '#6EE7B7' },
  pillBlue: { backgroundColor: '#EEF2FF', borderWidth: 1, borderColor: '#A5B4FC' },
  pillText: { fontSize: 11, fontWeight: '700', color: '#1E293B' },

  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTitle: { fontWeight: '700', fontSize: 14, color: '#64748B', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 },

  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  rowLabel: { fontSize: 14, color: '#475569' },
  rowValue: { fontSize: 14, fontWeight: '600', color: '#1E293B', maxWidth: '55%', textAlign: 'right' },

  appRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  appLabel: { fontSize: 14, color: '#1E293B', fontWeight: '500' },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99 },
  badgeRed: { backgroundColor: '#FEE2E2' },
  badgeGreen: { backgroundColor: '#DCFCE7' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeTextRed: { color: '#DC2626' },
  badgeTextGreen: { color: '#16A34A' },

  syncText: { textAlign: 'center', color: '#94A3B8', fontSize: 12, marginBottom: 16 },
  unpairBtn: { alignItems: 'center', paddingVertical: 14 },
  unpairText: { color: '#EF4444', fontWeight: '600', fontSize: 14 },

  // Parent message modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 24, paddingBottom: 40, maxHeight: '70%',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1E293B', marginBottom: 16, textAlign: 'center' },
  modalScroll: { maxHeight: 300 },
  msgBubble: { backgroundColor: '#EEF2FF', borderRadius: 16, padding: 16, marginBottom: 10 },
  msgText: { fontSize: 16, color: '#1E293B', fontWeight: '500', lineHeight: 24 },
  msgTime: { fontSize: 11, color: '#94A3B8', marginTop: 6 },
  modalBtn: { backgroundColor: '#6366F1', borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 16 },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
