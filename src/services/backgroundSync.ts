import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { format } from 'date-fns';
import { syncRules, postUsage } from './api';
import { RulesEngine } from '../../RulesEngine';
import { enforceInternetControl } from './vpnService';

const TASK_NAME = 'USAGE_SYNC';
const INTERVAL_SECS = 15 * 60; // every 15 minutes

TaskManager.defineTask(TASK_NAME, async () => {
  try {
    // 1. Pull latest rules
    const rules = await syncRules();
    await RulesEngine.save(rules);
    await enforceInternetControl(); // re-evaluate full internet control after rules update

    // 2. Report usage (Android only — reads from native UsageModule)
    if (typeof (global as any).UsageModule !== 'undefined') {
      const usageModule = (global as any).UsageModule;
      const today = format(new Date(), 'yyyy-MM-dd');
      const rawUsage = await usageModule.getDailyUsage(today);

      const entries = Object.entries(rawUsage as Record<string, number>).map(
        ([packageName, minutesUsed]) => ({ packageName, minutesUsed })
      );

      if (entries.length > 0) {
        await postUsage({ date: today, entries });
      }
    }

    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundSync() {
  const status = await BackgroundFetch.getStatusAsync();
  if (
    status === BackgroundFetch.BackgroundFetchStatus.Restricted ||
    status === BackgroundFetch.BackgroundFetchStatus.Denied
  ) {
    return;
  }

  const isRegistered = await TaskManager.isTaskRegisteredAsync(TASK_NAME);
  if (!isRegistered) {
    await BackgroundFetch.registerTaskAsync(TASK_NAME, {
      minimumInterval: INTERVAL_SECS,
      stopOnTerminate: false,
      startOnBoot: true,
    });
  }
}
