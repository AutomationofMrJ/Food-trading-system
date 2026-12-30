import { dayLabel, toIso } from '../engine/calendar';
import { createDemo } from '../engine/demo';
import { moveTo } from '../engine/time';
import type { Plan } from '../engine/types';

/** Everything is kept in this browser. Without storage the planner still works, it just forgets. */
const PLAN_KEY = 'kiwi-load-planner/v1';
const LEVELS_KEY = 'kiwi-load-planner/practice';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private window or storage switched off.
  }
}

const isPlan = (value: unknown): value is Plan => {
  const plan = value as Plan | null;
  return (
    !!plan &&
    typeof plan.today === 'string' &&
    Array.isArray(plan.sizes) &&
    Array.isArray(plan.growers) &&
    Array.isArray(plan.skipped) &&
    Array.isArray(plan.pallets) &&
    typeof plan.told?.early === 'object' &&
    typeof plan.vehicle?.rows === 'number'
  );
};

export interface Opened {
  plan: Plan;
  /** Said once after opening, when time has passed. */
  notice: string | null;
}

/** The saved plan, brought to today. Sample data always starts fresh on a new day. */
export function openPlan(today = toIso(new Date())): Opened {
  const saved = read(PLAN_KEY);
  if (!isPlan(saved)) return { plan: createDemo(today), notice: null };
  if (saved.today === today) return { plan: saved, notice: null };
  if (saved.sample || saved.today > today) return { plan: createDemo(today), notice: null };
  const plan = moveTo(saved, today);
  const landed = saved.pallets.length > 0 && plan.pallets.length === 0;
  return {
    plan,
    notice: `Moved to ${dayLabel(today, 0)}, minus the sales you expected.${landed ? ` Your planned ${saved.vehicle.kind} counts as landed.` : ''} Do a quick count.`,
  };
}

export const savePlan = (plan: Plan): void => write(PLAN_KEY, plan);

export function solvedLevels(): string[] {
  const saved = read(LEVELS_KEY);
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
}

export const saveSolvedLevels = (ids: string[]): void => write(LEVELS_KEY, ids);
