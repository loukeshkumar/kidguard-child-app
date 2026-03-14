'use client';
// app/rules/[deviceId]/page.tsx
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Clock, Shield, Smartphone, Globe, Zap } from 'lucide-react';
import { getRules, updateRules, grantOverride } from '../../../lib/api';
import type { RulesPayload, DayKey, AppRule } from '../../../lib/api';
import Link from 'next/link';

const DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Mon' }, { key: 'tue', label: 'Tue' }, { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' }, { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' }, { key: 'sun', label: 'Sun' },
];

const CONTENT_CATEGORIES = [
  { id: 'adult', label: 'Adult content', icon: '🔞' },
  { id: 'gambling', label: 'Gambling', icon: '🎰' },
  { id: 'violence', label: 'Violence', icon: '💢' },
  { id: 'social_media', label: 'Social media', icon: '📱' },
  { id: 'gaming', label: 'Online gaming', icon: '🎮' },
  { id: 'streaming', label: 'Video streaming', icon: '🎬' },
];

const DEFAULT_RULES: RulesPayload = {
  internetSchedule: {
    mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: []
  },
  appRules: [],
  blockedCategories: [],
  blockedDomains: [],
  dailyLimitMins: 120,
  appTimeLimits: {},
};

export default function RulesPage() {
  const params = useParams();
  const deviceId = params.deviceId as string;
  const qc = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [overrideMins, setOverrideMins] = useState(30);
  const [newDomain, setNewDomain] = useState('');
  const [newApp, setNewApp] = useState({ packageName: '', label: '', action: 'block' as 'block' | 'allow' });

  const { data: rules, isLoading } = useQuery<RulesPayload>({
    queryKey: ['rules', deviceId],
    queryFn: () => getRules(deviceId),
  });

  const [draft, setDraft] = useState<RulesPayload | null>(null);
  const current = draft ?? rules ?? DEFAULT_RULES;

  const saveMutation = useMutation({
    mutationFn: () => updateRules(deviceId, current),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rules', deviceId] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      setDraft(null);
    },
  });

  const overrideMutation = useMutation({
    mutationFn: () => grantOverride(deviceId, overrideMins),
  });

  const update = (patch: Partial<RulesPayload>) => setDraft(d => ({ ...(d ?? current), ...patch }));

  const toggleDay = (day: DayKey) => {
    const sched = { ...current.internetSchedule };
    sched[day] = sched[day].length > 0 ? [] : [['08:00', '20:00']];
    update({ internetSchedule: sched });
  };

  const updateDayWindow = (day: DayKey, idx: number, part: 0 | 1, value: string) => {
    const sched = { ...current.internetSchedule };
    const windows = sched[day].map(w => [...w] as [string, string]);
    windows[idx][part] = value;
    sched[day] = windows;
    update({ internetSchedule: sched });
  };

  const toggleCategory = (cat: string) => {
    const cats = current.blockedCategories.includes(cat)
      ? current.blockedCategories.filter(c => c !== cat)
      : [...current.blockedCategories, cat];
    update({ blockedCategories: cats });
  };

  const addDomain = () => {
    if (!newDomain.trim()) return;
    update({ blockedDomains: [...current.blockedDomains, newDomain.trim().toLowerCase()] });
    setNewDomain('');
  };

  const removeDomain = (d: string) =>
    update({ blockedDomains: current.blockedDomains.filter(x => x !== d) });

  const addAppRule = () => {
    if (!newApp.packageName || !newApp.label) return;
    update({ appRules: [...current.appRules, { ...newApp }] });
    setNewApp({ packageName: '', label: '', action: 'block' });
  };

  const removeAppRule = (pkg: string) =>
    update({ appRules: current.appRules.filter(r => r.packageName !== pkg) });

  if (isLoading) return <div className="flex items-center justify-center min-h-screen text-slate-400">Loading rules…</div>;

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-3xl mx-auto px-6 py-8">
        <div className="flex items-center gap-4 mb-6">
          <Link href="/" className="text-slate-400 hover:text-slate-700">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Rules editor</h1>
            <p className="text-slate-500 text-sm">Changes push instantly to the device</p>
          </div>
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => saveMutation.mutate()}
              disabled={!draft || saveMutation.isPending}
              className="px-5 py-2 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-40 transition"
            >
              {saved ? '✓ Saved!' : saveMutation.isPending ? 'Saving…' : 'Save rules'}
            </button>
          </div>
        </div>

        {/* Override Card */}
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 mb-6 flex items-center gap-4">
          <Zap className="text-amber-500 w-6 h-6 flex-shrink-0" />
          <div className="flex-1">
            <p className="font-semibold text-amber-800">Grant temporary override</p>
            <p className="text-sm text-amber-600">Temporarily unlock all restrictions</p>
          </div>
          <select
            value={overrideMins}
            onChange={e => setOverrideMins(Number(e.target.value))}
            className="border border-amber-300 rounded-xl px-3 py-1.5 text-sm bg-white text-slate-700 mr-2"
          >
            {[15, 30, 60, 90, 120].map(m => (
              <option key={m} value={m}>{m} min</option>
            ))}
          </select>
          <button
            onClick={() => overrideMutation.mutate()}
            disabled={overrideMutation.isPending}
            className="bg-amber-500 text-white px-4 py-2 rounded-xl font-semibold text-sm hover:bg-amber-600"
          >
            {overrideMutation.isPending ? '…' : 'Grant'}
          </button>
        </div>

        {/* Daily Screen Time Limit */}
        <Section icon={<Clock className="w-5 h-5 text-indigo-500" />} title="Daily screen time limit">
          <div className="flex items-center gap-4">
            <input
              type="range" min={0} max={480} step={15}
              value={current.dailyLimitMins}
              onChange={e => update({ dailyLimitMins: Number(e.target.value) })}
              className="flex-1 accent-indigo-600"
            />
            <span className="text-indigo-700 font-bold min-w-[80px] text-right">
              {current.dailyLimitMins === 0 ? 'No limit' : `${current.dailyLimitMins} min`}
            </span>
          </div>
        </Section>

        {/* Internet Schedule */}
        <Section icon={<Globe className="w-5 h-5 text-indigo-500" />} title="Internet schedule">
          <p className="text-xs text-slate-400 mb-3">Toggle a day to allow internet. Set allowed time windows.</p>
          <div className="space-y-3">
            {DAYS.map(({ key, label }) => {
              const windows = current.internetSchedule[key] ?? [];
              const on = windows.length > 0;
              return (
                <div key={key} className="flex items-start gap-3">
                  <button
                    onClick={() => toggleDay(key)}
                    className={`mt-0.5 w-10 h-6 rounded-full transition-colors flex-shrink-0 ${on ? 'bg-indigo-600' : 'bg-slate-200'}`}
                    style={{ position: 'relative' }}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </button>
                  <span className="w-10 text-sm font-medium text-slate-700 mt-0.5">{label}</span>
                  <div className="flex-1 space-y-1">
                    {windows.map((w, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          type="time" value={w[0]}
                          onChange={e => updateDayWindow(key, i, 0, e.target.value)}
                          className="border border-slate-300 rounded-lg px-2 py-1 text-sm"
                        />
                        <span className="text-slate-400 text-sm">to</span>
                        <input
                          type="time" value={w[1]}
                          onChange={e => updateDayWindow(key, i, 1, e.target.value)}
                          className="border border-slate-300 rounded-lg px-2 py-1 text-sm"
                        />
                      </div>
                    ))}
                    {!on && <span className="text-xs text-slate-400 italic">Blocked all day</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>

        {/* Content Filter Categories */}
        <Section icon={<Shield className="w-5 h-5 text-indigo-500" />} title="Content filter">
          <p className="text-xs text-slate-400 mb-3">Block entire categories via DNS filtering</p>
          <div className="grid grid-cols-2 gap-2">
            {CONTENT_CATEGORIES.map(c => {
              const blocked = current.blockedCategories.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => toggleCategory(c.id)}
                  className={`flex items-center gap-2 p-3 rounded-xl border-2 text-left transition-all ${blocked ? 'border-red-400 bg-red-50 text-red-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                >
                  <span>{c.icon}</span>
                  <span className="text-sm font-medium">{c.label}</span>
                  {blocked && <span className="ml-auto text-xs font-bold text-red-500">BLOCKED</span>}
                </button>
              );
            })}
          </div>
        </Section>

        {/* Custom Domains */}
        <Section icon={<Globe className="w-5 h-5 text-red-400" />} title="Blocked domains">
          <div className="flex gap-2 mb-3">
            <input
              value={newDomain}
              onChange={e => setNewDomain(e.target.value)}
              placeholder="e.g. tiktok.com"
              className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
              onKeyDown={e => e.key === 'Enter' && addDomain()}
            />
            <button onClick={addDomain} className="bg-red-500 text-white px-4 rounded-xl text-sm font-semibold hover:bg-red-600">
              Block
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {current.blockedDomains.map(d => (
              <span key={d} className="flex items-center gap-1 bg-red-50 text-red-700 text-xs px-3 py-1 rounded-full border border-red-200">
                {d}
                <button onClick={() => removeDomain(d)} className="ml-1 hover:text-red-900">×</button>
              </span>
            ))}
          </div>
        </Section>

        {/* App Rules */}
        <Section icon={<Smartphone className="w-5 h-5 text-indigo-500" />} title="App rules">
          <p className="text-xs text-slate-400 mb-3">
            Android: use package name (e.g. com.tiktok.android). iOS: use bundle ID (e.g. com.zhiliaoapp.musically).
          </p>
          <div className="grid grid-cols-1 gap-2 mb-3">
            <input
              value={newApp.label}
              onChange={e => setNewApp(a => ({ ...a, label: e.target.value }))}
              placeholder="App name (e.g. TikTok)"
              className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
            <input
              value={newApp.packageName}
              onChange={e => setNewApp(a => ({ ...a, packageName: e.target.value }))}
              placeholder="Package / Bundle ID"
              className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <select
                value={newApp.action}
                onChange={e => setNewApp(a => ({ ...a, action: e.target.value as 'block' | 'allow' }))}
                className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
              >
                <option value="block">Block</option>
                <option value="allow">Allow only (whitelist)</option>
              </select>
              <button
                onClick={addAppRule}
                className="bg-indigo-600 text-white px-4 rounded-xl text-sm font-semibold hover:bg-indigo-700"
              >
                Add
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {current.appRules.map(r => (
              <div key={r.packageName} className={`flex items-center justify-between p-3 rounded-xl border ${r.action === 'block' ? 'border-red-200 bg-red-50' : 'border-green-200 bg-green-50'}`}>
                <div>
                  <p className="font-semibold text-sm text-slate-800">{r.label}</p>
                  <p className="text-xs text-slate-400 font-mono">{r.packageName}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${r.action === 'block' ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                    {r.action.toUpperCase()}
                  </span>
                  <button onClick={() => removeAppRule(r.packageName)} className="text-slate-400 hover:text-red-500 text-lg leading-none">×</button>
                </div>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl p-5 mb-4 border border-slate-200">
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <h2 className="font-bold text-slate-800">{title}</h2>
      </div>
      {children}
    </div>
  );
}
