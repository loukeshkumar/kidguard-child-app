// src/services/RulesEngine.ts
// This service holds the parsed rules and exposes helper methods
// used by native modules to decide what to allow or block.

import { getDay, format } from 'date-fns';
import * as SecureStore from 'expo-secure-store';

export type DayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
const DAY_KEYS: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export interface AppRule {
  packageName: string;
  label: string;
  /** block = always blocked, allow = always allowed, schedule = time-window based */
  action: 'block' | 'allow' | 'schedule';
  /** Only used when action === 'schedule'. Per-day allowed time windows. */
  schedule?: Record<DayKey, [string, string][]>;
}

export interface Rules {
  internetSchedule: Record<DayKey, [string, string][]>; // { mon: [["08:00","20:00"]] }
  appRules: AppRule[];
  blockedCategories: string[];
  blockedDomains: string[];
  dailyLimitMins: number;
  appTimeLimits: Record<string, number>; // { "com.tiktok.android": 60 }
}

const RULES_KEY = 'cached_rules';

class RulesEngineClass {
  private rules: Rules | null = null;
  private overrideUntil: Date | null = null;

  async load(): Promise<void> {
    const raw = await SecureStore.getItemAsync(RULES_KEY);
    if (raw) this.rules = JSON.parse(raw);
  }

  async save(rules: Rules): Promise<void> {
    this.rules = rules;
    await SecureStore.setItemAsync(RULES_KEY, JSON.stringify(rules));
  }

  activateOverride(durationMins: number) {
    this.overrideUntil = new Date(Date.now() + durationMins * 60_000);
  }

  private isOverrideActive(): boolean {
    return this.overrideUntil !== null && new Date() < this.overrideUntil;
  }

  // Is internet allowed right now based on the schedule?
  isInternetAllowed(): boolean {
    if (this.isOverrideActive()) return true;
    if (!this.rules) return true; // default allow if no rules loaded

    const dayKey = DAY_KEYS[getDay(new Date())];
    const windows = this.rules.internetSchedule[dayKey] ?? [];
    if (windows.length === 0) return false; // no windows = fully blocked today

    const now = format(new Date(), 'HH:mm');
    return windows.some(([start, end]) => now >= start && now <= end);
  }

  // Should this app be blocked from launching?
  isAppBlocked(packageName: string): boolean {
    if (this.isOverrideActive()) return false;
    if (!this.rules) return false;

    const rule = this.rules.appRules.find(r => r.packageName === packageName);
    if (rule) return rule.action === 'block';
    return false;
  }

  /**
   * Is this app allowed to use internet right now?
   * - action 'block'    → always false
   * - action 'allow'    → always true
   * - action 'schedule' → true only inside configured time windows for today
   * Apps not in the list default to allowed.
   */
  isAppInternetAllowed(packageName: string): boolean {
    if (this.isOverrideActive()) return true;
    if (!this.rules) return true;

    const rule = this.rules.appRules.find(r => r.packageName === packageName);
    if (!rule) return true;
    if (rule.action === 'block') return false;
    if (rule.action === 'allow') return true;

    // 'schedule' mode
    const schedule = rule.schedule;
    if (!schedule) return false;
    const dayKey = DAY_KEYS[getDay(new Date())];
    const windows = schedule[dayKey] ?? [];
    if (windows.length === 0) return false;
    const now = format(new Date(), 'HH:mm');
    return windows.some(([start, end]) => now >= start && now <= end);
  }

  /** Returns all package names that should be internet-blocked right now. */
  getBlockedPackages(): string[] {
    if (this.isOverrideActive()) return [];
    if (!this.rules) return [];
    return this.rules.appRules
      .filter(r => !this.isAppInternetAllowed(r.packageName))
      .map(r => r.packageName);
  }

  // Has this app hit its daily time limit?
  isAppTimeLimitHit(packageName: string, minutesUsedToday: number): boolean {
    if (this.isOverrideActive()) return false;
    const limit = this.rules?.appTimeLimits[packageName];
    if (!limit) return false;
    return minutesUsedToday >= limit;
  }

  // Has total daily screen time limit been hit?
  isDailyLimitHit(totalMinsToday: number): boolean {
    if (this.isOverrideActive()) return false;
    const limit = this.rules?.dailyLimitMins ?? 0;
    if (!limit) return false;
    return totalMinsToday >= limit;
  }

  isDomainBlocked(domain: string): boolean {
    if (this.isOverrideActive()) return false;
    return this.rules?.blockedDomains.some(d => domain.endsWith(d)) ?? false;
  }

  getRules(): Rules | null {
    return this.rules;
  }
}

export const RulesEngine = new RulesEngineClass();
