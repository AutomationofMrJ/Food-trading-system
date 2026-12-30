import { useCallback, useMemo, useReducer } from 'react';
import { type View, derive } from '../engine/derive';
import type { Plan, SizeId } from '../engine/types';

/** The last thing that happened. The screen uses it to show what changed. */
export interface Change {
  n: number;
  text: string;
  /** Changes with the same key, like one long drag, count as one step. */
  key?: string;
  /** How far each size lasted before the change. */
  before: Record<SizeId, number>;
}

interface State {
  plan: Plan;
  past: Plan[];
  future: Plan[];
  change: Change | null;
}

type Action =
  | { type: 'do'; plan: Plan; text: string; key?: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'open'; plan: Plan };

const STEPS_KEPT = 80;

const reachPerSize = (plan: Plan): Change['before'] =>
  Object.fromEntries(derive(plan).lanes.map((lane) => [lane.size.id, lane.reach]));

function reduce(state: State, action: Action): State {
  const n = (state.change?.n ?? 0) + 1;
  switch (action.type) {
    case 'do': {
      const { plan, text, key } = action;
      const going = key !== undefined && key === state.change?.key;
      if (plan === state.plan) return state;
      // Dragged all the way back to where it started: nothing happened.
      if (going && plan === state.past.at(-1)) {
        return { ...state, plan, past: state.past.slice(0, -1), change: null };
      }
      return {
        plan,
        past: going ? state.past : [...state.past.slice(1 - STEPS_KEPT), state.plan],
        future: [],
        change: going ? { ...state.change!, text } : { n, text, key, before: reachPerSize(state.plan) },
      };
    }
    case 'undo': {
      const plan = state.past.at(-1);
      if (!plan) return state;
      return {
        plan,
        past: state.past.slice(0, -1),
        future: [state.plan, ...state.future],
        change: { n, text: 'Undone.', before: reachPerSize(state.plan) },
      };
    }
    case 'redo': {
      const [plan, ...future] = state.future;
      if (!plan) return state;
      return {
        plan,
        past: [...state.past, state.plan],
        future,
        change: { n, text: 'Done again.', before: reachPerSize(state.plan) },
      };
    }
    case 'open':
      return { plan: action.plan, past: [], future: [], change: null };
  }
}

export interface Planner {
  plan: Plan;
  view: View;
  change: Change | null;
  canUndo: boolean;
  canRedo: boolean;
  /** Change the plan. `text` says what happened, in one sentence. */
  act: (plan: Plan, text: string, key?: string) => void;
  undo: () => void;
  redo: () => void;
  /** Start with another plan, without history. */
  open: (plan: Plan) => void;
}

export function usePlanner(create: () => Plan): Planner {
  const [state, dispatch] = useReducer(reduce, null, () => ({ plan: create(), past: [], future: [], change: null }));
  const view = useMemo(() => derive(state.plan), [state.plan]);
  const act = useCallback((plan: Plan, text: string, key?: string) => dispatch({ type: 'do', plan, text, key }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  const open = useCallback((plan: Plan) => dispatch({ type: 'open', plan }), []);
  return {
    plan: state.plan,
    view,
    change: state.change,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    act,
    undo,
    redo,
    open,
  };
}
