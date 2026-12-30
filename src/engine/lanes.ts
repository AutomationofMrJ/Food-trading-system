import { casesInLayers, casesPerPallet, packOf } from './catalog';
import { Flow } from './flow';
import type { GrowerId, Plan, Size, SizeId } from './types';
import { FAR, salesPerDay, type World } from './world';

/** Less than this many cases is rounding, not a problem. */
const CRUMB = 0.5;

export type BlockKind = 'store' | 'coming' | 'load' | 'swap';

/** One pallet (or part of one) in a lane. Its length is how long it takes to sell. */
export interface Block {
  key: string;
  kind: BlockKind;
  /** The fruit in it. Differs from the lane when another size fills in. */
  size: SizeId;
  start: number;
  end: number;
  cases: number;
  /** 1 is a full pallet. */
  pallets: number;
  landed: number;
  /** From this moment the fruit is too old, or null when it all sells in time. */
  oldFrom: number | null;
  oldCases: number;
  palletId?: string;
  grower?: GrowerId;
  arrivalId?: string;
}

/** A stretch of days without fruit. */
export interface Gap {
  start: number;
  end: number;
  cases: number;
}

/** A pallet that still has to be loaded to get the lane to the next truck. */
export interface Ghost {
  start: number;
  end: number;
  layers: number;
  pallets: number;
  cases: number;
}

export interface Lane {
  size: Size;
  /** Everyday sales, all customers together. */
  perDay: number;
  /** Cases that really leave per day, with promos, extra sales and filling in for another size. */
  demand: number[];
  blocks: Block[];
  /** Empty days before the truck lands. No truck can fix these, only another size can. */
  early: Gap[];
  /** Empty days between landing and the next truck. More pallets fix these. */
  late: Gap[];
  /** Customers know about these empty days, so there is nothing left to do. */
  told: { early: boolean; late: boolean };
  /** Moment the last case is sold. */
  reach: number;
  earlyCases: number;
  missingCases: number;
  ghosts: Ghost[];
  oldCases: number;
  covered: boolean;
  /** Nobody buys this size and there is none of it. It does not count for the goals. */
  idle: boolean;
}

interface Unit extends Omit<Block, 'start' | 'end' | 'oldFrom' | 'oldCases'> {
  /** First day it can be sold. */
  from: number;
}

/** Cut a pile into pallets, the opened pallet first. */
function cut(cases: number, perPallet: number): number[] {
  const full = Math.floor(cases / perPallet + 1e-9);
  const rest = cases - full * perPallet;
  return [...(rest > 1e-6 ? [rest] : []), ...new Array<number>(full).fill(perPallet)];
}

function unitsOf(plan: Plan, world: World, size: Size): Unit[] {
  const perPallet = casesPerPallet(size);
  const units: Unit[] = [];
  const add = (unit: Omit<Unit, 'pallets' | 'size'>) =>
    units.push({ ...unit, size: size.id, pallets: unit.cases / perPallet });

  const lots = [...(plan.stock[size.id] ?? [])].sort((a, b) => a.landed - b.landed);
  lots.forEach((lot, l) =>
    cut(lot.cases, perPallet).forEach((cases, i) =>
      add({ key: `store-${l}-${i}`, kind: 'store', cases, landed: lot.landed, from: 0 }),
    ),
  );
  for (const arrival of world.arrivals) {
    cut(arrival.cases[size.id] ?? 0, perPallet).forEach((cases, i) =>
      add({
        key: `${arrival.id}-${i}`,
        kind: 'coming',
        cases,
        landed: arrival.day,
        from: arrival.day,
        arrivalId: arrival.id,
      }),
    );
  }
  for (const pallet of plan.pallets) {
    for (const part of pallet.parts) {
      if (part.size !== size.id) continue;
      add({
        key: `load-${pallet.id}`,
        kind: 'load',
        cases: casesInLayers(size, part.layers),
        landed: plan.landDay,
        from: plan.landDay,
        palletId: pallet.id,
        grower: pallet.grower,
      });
    }
  }
  // Oldest fruit goes out first. The sort is stable, so equal days keep their order.
  return units.sort((a, b) => a.from - b.from || a.landed - b.landed);
}

/** Lay the pallets head to tail and note every stretch without fruit up to `until`. */
function lay(units: Unit[], flow: Flow, shelfDays: number, until: number) {
  const blocks: Block[] = [];
  const gaps: Gap[] = [];
  const gap = (start: number, end: number) => {
    const cases = flow.between(start, end);
    if (cases > CRUMB) gaps.push({ start, end, cases });
  };

  let now = 0;
  for (const { from, ...unit } of units) {
    const start = Math.max(now, from);
    if (now < until) gap(now, Math.min(start, until));
    const end = flow.goneBy(start, unit.cases);
    const tooOld = unit.landed + shelfDays;
    const oldFrom = end > tooOld + 1e-6 ? Math.max(start, tooOld) : null;
    const oldCases = oldFrom === null ? 0 : unit.cases - flow.between(start, oldFrom);
    blocks.push({ ...unit, start, end, oldFrom: oldCases > CRUMB ? oldFrom : null, oldCases });
    now = end;
  }
  if (now < until) gap(now, until);
  return { blocks, gaps, reach: now };
}

/** Pallets needed from `start` to bring in `missing` cases, each as long as it will really last. */
function ghostsFor(size: Size, start: number, missing: number, flow: Flow, oldDay: number): Ghost[] {
  const pack = packOf(size);
  const perPallet = casesPerPallet(size);
  const ghosts: Ghost[] = [];
  let from = start;
  let left = missing;
  while (left > CRUMB && ghosts.length < 40) {
    let layers = pack.layers;
    const lastOne = left <= perPallet + CRUMB;
    // A slow size: a full pallet would get too old, so ask for just enough layers.
    if (lastOne && flow.goneBy(from, perPallet) > oldDay + 1e-6) {
      const enough = Math.ceil((left - CRUMB) / pack.casesPerLayer / pack.layerStep) * pack.layerStep;
      layers = Math.min(pack.layers, Math.max(pack.layerStep, enough));
    }
    const cases = casesInLayers(size, layers);
    const end = flow.goneBy(from, cases);
    ghosts.push({ start: from, end, layers, pallets: layers / pack.layers, cases });
    left -= cases;
    from = end;
  }
  return ghosts;
}

export const needDayOf = (plan: Plan): number => plan.nextDay + plan.spareDays;
export const oldDayOf = (plan: Plan): number => plan.landDay + plan.shelfDays;

/** Every size as a lane of pallets over time. */
export function lanesOf(plan: Plan, world: World): Lane[] {
  const needDay = needDayOf(plan);
  const oldDay = oldDayOf(plan);

  // First see which sizes run out, then charge the size that fills in for them.
  const extra: Record<SizeId, number[]> = {};
  const filled: Record<SizeId, Gap[]> = {};
  for (const size of plan.sizes) {
    const swap = plan.swaps[size.id];
    if (!swap || !world.demand[swap.use]) continue;
    const until = swap.until === 'next' ? needDay : plan.landDay;
    const { gaps } = lay(unitsOf(plan, world, size), new Flow(world.demand[size.id]), plan.shelfDays, until);
    filled[size.id] = gaps;
    const days = (extra[swap.use] ??= new Array<number>(FAR).fill(0));
    for (const gap of gaps) {
      for (let day = Math.floor(gap.start); day < gap.end; day++) {
        const share = Math.min(day + 1, gap.end) - Math.max(day, gap.start);
        days[day] += world.demand[size.id][day] * share;
      }
    }
  }

  return plan.sizes.map((size) => {
    const demand = extra[size.id]
      ? world.demand[size.id].map((cases, day) => cases + extra[size.id][day])
      : world.demand[size.id];
    const flow = new Flow(demand);
    const { blocks, gaps, reach } = lay(unitsOf(plan, world, size), flow, plan.shelfDays, needDay);

    const early: Gap[] = [];
    const late: Gap[] = [];
    const swap = plan.swaps[size.id];
    const swapUntil = swap ? (swap.until === 'next' ? needDay : plan.landDay) : 0;
    const put = (list: Gap[], start: number, end: number) => {
      const from = Math.max(start, swapUntil);
      const cases = flow.between(from, end);
      if (cases > CRUMB) list.push({ start: from, end, cases });
    };
    for (const gap of gaps) {
      put(early, gap.start, Math.min(gap.end, plan.landDay));
      put(late, Math.max(gap.start, plan.landDay), gap.end);
    }
    if (swap) {
      const fill = plan.sizes.find((s) => s.id === swap.use);
      for (const [i, gap] of (filled[size.id] ?? []).entries()) {
        blocks.push({
          key: `swap-${i}`,
          kind: 'swap',
          size: swap.use,
          start: gap.start,
          end: gap.end,
          cases: gap.cases,
          pallets: fill ? gap.cases / casesPerPallet(fill) : 1,
          landed: 0,
          oldFrom: null,
          oldCases: 0,
        });
      }
      blocks.sort((a, b) => a.start - b.start);
    }

    const missingCases = late.reduce((sum, gap) => sum + gap.cases, 0);
    const earlyCases = early.reduce((sum, gap) => sum + gap.cases, 0);
    // Told once is enough, unless it gets clearly worse.
    const knows = (cases: number, told = 0) => cases > 0 && cases <= told * 1.05;
    const told = {
      early: knows(earlyCases, plan.told.early[size.id]),
      late: knows(missingCases, plan.told.late[size.id]),
    };
    return {
      size,
      perDay: salesPerDay(plan, size.id),
      demand,
      blocks,
      early,
      late,
      told,
      reach,
      earlyCases,
      missingCases,
      ghosts: missingCases > 0 ? ghostsFor(size, late[0].start, missingCases, flow, oldDay) : [],
      oldCases: blocks.reduce((sum, block) => sum + block.oldCases, 0),
      covered: (early.length === 0 || told.early) && (late.length === 0 || told.late),
      idle: blocks.length === 0 && demand.every((cases) => cases === 0),
    };
  });
}
