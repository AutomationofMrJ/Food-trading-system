import { type Lane, lanesOf, needDayOf, oldDayOf } from './lanes';
import { type Left, type Load, leftOf, loadOf } from './load';
import type { Plan, SizeId } from './types';
import { type World, worldOf } from './world';

/** Everything the screen shows, worked out from the plan. */
export interface View {
  world: World;
  lanes: Lane[];
  load: Load;
  left: Left;
  /** Lanes must reach this day. */
  needDay: number;
  /** Fruit from this truck is too old after this day. */
  oldDay: number;
}

export function derive(plan: Plan): View {
  const world = worldOf(plan);
  const lanes = lanesOf(plan, world);
  const load = loadOf(plan);
  return {
    world,
    lanes,
    load,
    left: leftOf(plan, world),
    needDay: needDayOf(plan),
    oldDay: oldDayOf(plan),
  };
}

export const laneOf = (view: View, size: SizeId): Lane => {
  const lane = view.lanes.find((l) => l.size.id === size);
  if (!lane) throw new Error(`Unknown size ${size}`);
  return lane;
};
