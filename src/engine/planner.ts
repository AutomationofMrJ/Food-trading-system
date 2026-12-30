import { packOf } from './catalog';
import { type View, derive, laneOf } from './derive';
import type { Block, Lane } from './lanes';
import {
  type LoadResult,
  type Refusal,
  freeLayersOf,
  growersWith,
  openPalletFor,
  overbookedOf,
  packIdOf,
  put,
  rebuild,
  sizeOf,
  takeOff,
} from './load';
import type { GrowerId, Pallet, Plan, SizeId } from './types';

/**
 * The planner does what a good trader does, one pallet at a time:
 * 1. Help the size that runs out first.
 * 2. Share pallets between slow sizes, so nothing gets old.
 * 3. Fill the last spots with what sells quickest.
 */

const lastLoaded = (lane: Lane): Block | undefined => lane.blocks.filter((b) => b.kind === 'load').at(-1);

/** How far a lane reaches after a load, and whether that fruit still sells in time. */
function outcome(plan: Plan, size: SizeId, view = derive(plan)) {
  const lane = laneOf(view, size);
  return { reach: lane.reach, old: (lastLoaded(lane)?.oldCases ?? 0) > 0, view };
}

/** Load the next pallet a size needs. A partner on a half-empty pallet comes first if that is enough. */
export function loadNext(plan: Plan, size: SizeId, grower?: GrowerId): LoadResult {
  const view = derive(plan);
  const lane = laneOf(view, size);
  const pack = packOf(lane.size);

  const open = openPalletFor(plan, view.left, lane.size, 1, grower);
  if (open) {
    const layers = freeLayersOf(plan, open);
    const enough = layers * pack.casesPerLayer >= lane.missingCases - 0.5;
    const has = (view.left[open.grower][size] ?? 0) >= layers / pack.layers - 1e-6;
    if (enough && has) {
      const joined = put(plan, view.world, size, layers, open.grower);
      if ('plan' in joined && !outcome(joined.plan, size).old) return joined;
    }
  }

  const ghost = lane.ghosts[0];
  if (ghost) return put(plan, view.world, size, ghost.layers, grower);

  // Nothing needed any more. Offer a full pallet, or a half one when a full one would get old.
  const full = put(plan, view.world, size, pack.layers, grower);
  if ('refused' in full || !outcome(full.plan, size).old) return full;
  const half = put(plan, view.world, size, pack.layers / 2, grower);
  return 'plan' in half && !outcome(half.plan, size).old ? half : full;
}

/** Take the last pallet of a size off again. On a shared pallet only its own layers go. */
export function unloadLast(plan: Plan, size: SizeId): Plan {
  const last = lastLoaded(laneOf(derive(plan), size));
  const pallet = plan.pallets.find((p) => p.id === last?.palletId);
  return pallet ? rebuild(plan, pallet.id, pallet.parts.filter((part) => part.size !== size)) : plan;
}

/** Load or take off pallets until the row of a size ends as near to `day` as whole pallets allow. */
export function pullTo(start: Plan, size: SizeId, day: number): { plan: Plan; refused?: Refusal } {
  const reachOf = (plan: Plan) => laneOf(derive(plan), size).reach;
  let plan = start;
  let reach = reachOf(start);
  const longer = day > reach;
  for (let guard = 0; guard < 60; guard++) {
    const result: LoadResult | Plan = longer ? loadNext(plan, size) : unloadLast(plan, size);
    if ('refused' in result) return { plan, refused: result.refused };
    const next = 'plan' in result ? result.plan : result;
    if (next === plan) break;
    const after = reachOf(next);
    // Snap to the nearest end: past the middle of a pallet means you want it.
    const middle = Math.min(reach, after) + Math.abs(after - reach) / 2;
    if (longer ? day < middle : day > middle) break;
    plan = next;
    reach = after;
  }
  return { plan };
}

/** Leave a grower out, or let them join again. Their pallets come off the truck. */
export function skipGrower(plan: Plan, grower: GrowerId, skip: boolean): Plan {
  const skipped = plan.skipped.filter((id) => id !== grower);
  if (!skip) return { ...plan, skipped };
  const theirs = plan.pallets.filter((pallet) => pallet.grower === grower).map((pallet) => pallet.id);
  return { ...takeOff(plan, ...theirs), skipped: [...skipped, grower] };
}

/** Best size to finish a half-empty pallet with: one that still runs short, else the quickest seller. */
export function bestPartner(plan: Plan, pallet: Pallet, view = derive(plan)): SizeId | null {
  const free = freeLayersOf(plan, pallet);
  const choices = plan.sizes
    .filter((size) => size.pack === packIdOf(plan, pallet))
    .filter((size) => (view.left[pallet.grower]?.[size.id] ?? 0) >= free / packOf(size).layers - 1e-6)
    .map((size) => {
      const after = outcome(addLayers(plan, pallet, size.id, free), size.id);
      return { id: size.id, short: laneOf(view, size.id).missingCases > 0, reach: after.reach, old: after.old };
    })
    .filter((choice) => !choice.old)
    .sort((a, b) => Number(b.short) - Number(a.short) || a.reach - b.reach);
  return choices[0]?.id ?? null;
}

function addLayers(plan: Plan, pallet: Pallet, size: SizeId, layers: number): Plan {
  const same = pallet.parts.some((part) => part.size === size);
  const parts = same
    ? pallet.parts.map((part) => (part.size === size ? { ...part, layers: part.layers + layers } : part))
    : [...pallet.parts, { size, layers }];
  return rebuild(plan, pallet.id, parts);
}

/** Finish one half-empty pallet. Returns the same plan when nothing suits it. */
export function finishPallet(plan: Plan, palletId: string): Plan {
  const pallet = plan.pallets.find((p) => p.id === palletId);
  if (!pallet) return plan;
  const partner = bestPartner(plan, pallet);
  return partner ? addLayers(plan, pallet, partner, freeLayersOf(plan, pallet)) : plan;
}

/** Load what is needed to get every size to the next truck. */
export function fillGaps(start: Plan): Plan {
  let plan = start;
  const stuck = new Set<SizeId>();
  for (let guard = 0; guard < 200; guard++) {
    const lane = derive(plan)
      .lanes.filter((l) => l.ghosts.length > 0 && !stuck.has(l.size.id))
      .sort((a, b) => a.reach - b.reach)[0];
    if (!lane) break;
    const result = loadNext(plan, lane.size.id);
    if ('plan' in result) plan = result.plan;
    else stuck.add(lane.size.id);
  }
  for (const pallet of derive(plan).load.open) plan = finishPallet(plan, pallet.id);
  return plan;
}

/** Sizes you could add a full pallet of without any fruit getting old, quickest seller first. */
export function extras(plan: Plan, view = derive(plan)): { size: SizeId; reach: number }[] {
  return plan.sizes
    .map((size) => ({ size: size.id, result: put(plan, view.world, size.id, packOf(size).layers) }))
    .flatMap(({ size, result }) => {
      if ('refused' in result) return [];
      const after = outcome(result.plan, size);
      return after.old ? [] : [{ size, reach: after.reach }];
    })
    .sort((a, b) => a.reach - b.reach);
}

/** Fill the spots that are left with what sells quickest. */
export function topUp(start: Plan): Plan {
  let plan = start;
  for (let guard = 0; guard < 60; guard++) {
    const view = derive(plan);
    if (view.load.free === 0) break;
    const best = extras(plan, view)[0];
    if (!best) break;
    const result = put(plan, view.world, best.size, packOf(sizeOf(plan, best.size)).layers);
    if ('refused' in result) break;
    plan = result.plan;
  }
  return plan;
}

/** Sizes that can fill in when `size` runs out: same packing, close in size, and enough of it to not run out too. */
export function standIns(plan: Plan, size: SizeId, until: 'landing' | 'next', view = derive(plan)): SizeId[] {
  // A size that already fills in for another cannot be replaced itself.
  if (Object.values(plan.swaps).some((s) => s.use === size)) return [];
  const at = plan.sizes.findIndex((s) => s.id === size);
  return plan.sizes
    .map((s, i) => ({ s, steps: Math.abs(i - at) }))
    .filter(({ s, steps }) => steps > 0 && steps <= 2 && s.pack === plan.sizes[at].pack && !plan.swaps[s.id])
    .map(({ s, steps }) => {
      const after = derive({ ...plan, swaps: { ...plan.swaps, [size]: { use: s.id, until } } });
      const lane = laneOf(after, s.id);
      const enough = lane.early.length === 0 && (until === 'landing' || canStillLoad(plan, view, s.id));
      return { id: s.id, steps, reach: lane.reach, enough };
    })
    .filter((choice) => choice.enough)
    .sort((a, b) => a.steps - b.steps || b.reach - a.reach)
    .map((choice) => choice.id);
}

/** Sell another size for a while. A stand-in never needs a stand-in itself. */
export function swap(plan: Plan, size: SizeId, use: SizeId | null, until: 'landing' | 'next' = 'landing'): Plan {
  const swaps = Object.fromEntries(
    Object.entries(plan.swaps).filter(([from, to]) => from !== size && from !== use && to.use !== size),
  );
  if (use) swaps[size] = { use, until };
  return { ...plan, swaps };
}

/** Note that customers know about a shortage. The coach warns again when it gets worse. */
export function tell(plan: Plan, when: 'early' | 'late', sizes: SizeId[]): Plan {
  const view = derive(plan);
  const cases = Object.fromEntries(
    sizes.map((size) => [size, laneOf(view, size)[when === 'early' ? 'earlyCases' : 'missingCases']]),
  );
  return { ...plan, told: { ...plan.told, [when]: { ...plan.told[when], ...cases } } };
}

/** Smallest one-off sale that keeps a size from getting old, and the last day to make it. */
export function saveOld(plan: Plan, size: SizeId): { cases: number; before: number } | null {
  const lane = laneOf(derive(plan), size);
  const old = lane.blocks.filter((block) => block.oldCases > 0);
  if (old.length === 0) return null;
  const before = Math.max(1, Math.min(...old.map((block) => block.oldFrom ?? Infinity)));
  const step = packOf(lane.size).casesPerLayer;
  const day = Math.min(1, before - 1);
  const oldAfter = (cases: number) =>
    laneOf(derive({ ...plan, extraSales: [...plan.extraSales, { size, day, cases }] }), size).oldCases;
  let cases = Math.ceil(old[0].oldCases / step) * step;
  for (let guard = 0; guard < 100 && oldAfter(cases) > 0; guard++) cases += step;
  return { cases, before };
}

export interface Goals {
  /** Sizes that last until the next truck. */
  covered: { done: number; of: number; ok: boolean };
  /** Pallets on the truck, out of what it can carry. */
  full: { done: number; of: number; ok: boolean };
  /** Sizes where nothing gets too old. */
  fresh: { done: number; of: number; ok: boolean };
  /** How many of the three are met. */
  met: number;
}

/** The whole job in three goals: no empty shelf, no empty spot, no old fruit. */
export function goalsOf(plan: Plan, view = derive(plan)): Goals {
  const { load } = view;
  const lanes = view.lanes.filter((lane) => !lane.idle);
  const coveredOk = lanes.length > 0 && lanes.every((lane) => lane.covered);
  const freshOk = lanes.length > 0 && lanes.every((lane) => lane.oldCases === 0);
  const booked = overbookedOf(plan, view.left).length === 0;
  // An empty spot is fine when anything you put there would get too old.
  const full = load.used > 0 && load.open.length === 0 && booked && (load.full || extras(plan, view).length === 0);
  return {
    covered: { done: lanes.filter((lane) => lane.covered).length, of: lanes.length, ok: coveredOk },
    full: { done: load.used, of: load.used + load.free, ok: full },
    fresh: { done: lanes.filter((lane) => lane.oldCases === 0).length, of: lanes.length, ok: freshOk },
    met: Number(coveredOk) + Number(full) + Number(freshOk),
  };
}

export const canStillLoad = (plan: Plan, view: View, size: SizeId): boolean =>
  growersWith(plan, view.left, size, 1 / packOf(sizeOf(plan, size)).layers).length > 0;
