import { dayLabel, lastDayOf } from './calendar';
import { casesPerPallet, packOf } from './catalog';
import { type View, derive, laneOf } from './derive';
import type { Lane } from './lanes';
import { bestPartner, canStillLoad, extras, loadNext, saveOld, standIns } from './planner';
import { overbookedOf, takeOff } from './load';
import type { Plan, SizeId } from './types';

/** The next best step, in words a new colleague understands on day one. */
export type Topic = 'covered' | 'full' | 'fresh';

export type Step =
  | { do: 'fill' }
  | { do: 'topUp' }
  | { do: 'finish'; palletId: string }
  | { do: 'swap'; size: SizeId; use: SizeId; until: 'landing' | 'next' }
  | { do: 'trade'; palletId: string; size: SizeId }
  | { do: 'extraSale'; size: SizeId; day: number; cases: number }
  | { do: 'takeOff'; palletIds: string[] }
  | { do: 'tell'; when: 'early' | 'late'; sizes: SizeId[] }
  | { do: 'numbers' }
  | { do: 'order' };

export interface Advice {
  topic: Topic | 'done';
  text: string;
  detail: string;
  steps: { label: string; step: Step }[];
  /** Lanes to light up. */
  sizes: SizeId[];
}

/** 1, 2½, 0.8 */
export function palletsText(pallets: number): string {
  const whole = Math.floor(pallets + 1e-6);
  const rest = pallets - whole;
  if (rest < 0.03) return String(whole);
  if (Math.abs(rest - 0.5) < 0.03) return whole ? `${whole}½` : '½';
  return pallets.toFixed(1);
}

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const palletCount = (n: number): string => `${palletsText(n)} ${n <= 1 ? 'pallet' : 'pallets'}`;
const morePallets = (n: number): string => (n === 0.5 ? 'half a pallet more' : `${palletsText(n)} more ${n <= 1 ? 'pallet' : 'pallets'}`);
const list = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A pallet that is on the truck only to fill it. Taking it off leaves no size short. */
export function sparePallet(plan: Plan, view: View): string | null {
  const spare = view.lanes
    .flatMap((lane) => lane.blocks.filter((block) => block.kind === 'load' && block.start >= view.needDay - 1e-6))
    .filter((block) => plan.pallets.find((p) => p.id === block.palletId)?.parts.length === 1)
    .sort((a, b) => b.end - a.end)[0];
  return spare?.palletId ?? null;
}

function coveredAdvice(plan: Plan, view: View): Advice | null {
  const day = (n: number) => dayLabel(plan.today, n);

  const over = overbookedOf(plan, view.left)[0];
  if (over) {
    const name = plan.growers.find((grower) => grower.id === over.grower)?.name ?? '';
    const n = over.palletIds.length;
    return {
      topic: 'covered',
      text: `${name} can't deliver ${count(n, 'pallet')} of ${over.size} that ${n === 1 ? 'is' : 'are'} on the truck.`,
      detail: 'Take them off first, then see which size or grower can fill the hole.',
      steps: [{ label: n === 1 ? 'Take it off' : `Take ${n} off`, step: { do: 'takeOff', palletIds: over.palletIds } }],
      sizes: [over.size],
    };
  }

  const early = view.lanes
    .filter((lane) => lane.early.length > 0 && !lane.told.early)
    .sort((a, b) => a.early[0].start - b.early[0].start);
  if (early.length > 0) {
    // Help the ones that can be helped first.
    const solvable = early
      .map((lane) => ({ lane, choices: standIns(plan, lane.size.id, 'landing', view).slice(0, 2) }))
      .find(({ choices }) => choices.length > 0);
    const { size, early: gaps } = (solvable?.lane ?? early[0]) as Lane;
    const more =
      gaps[0].end < plan.landDay - 0.01
        ? `More lands on ${day(Math.floor(gaps[0].end + 0.01))}.`
        : `Your truck lands on ${day(plan.landDay)}.`;
    const ids = early.map((lane) => lane.size.id);
    if (solvable) {
      const others = early.length - 1;
      return {
        topic: 'covered',
        text: `Size ${size.id} runs out on ${day(lastDayOf(gaps[0].start))}. ${more}`,
        detail:
          'No truck gets there in time, but another size can fill in for those days.' +
          (others > 0 ? ` ${count(others, 'other size runs', 'other sizes run')} out early too.` : ''),
        steps: solvable.choices.map((use) => ({
          label: `Sell ${use}s instead`,
          step: { do: 'swap', size: size.id, use, until: 'landing' },
        })),
        sizes: ids,
      };
    }
    return {
      topic: 'covered',
      text:
        ids.length === 1
          ? `Size ${size.id} runs out on ${day(lastDayOf(gaps[0].start))}. ${more}`
          : `Sizes ${list(ids)} run out too early, the first on ${day(lastDayOf(gaps[0].start))}.`,
      detail: 'No other size has enough to fill in. Call your customers now, or buy a little nearby.',
      steps: [{ label: 'My customers know', step: { do: 'tell', when: 'early', sizes: ids } }],
      sizes: ids,
    };
  }

  const late = view.lanes.filter((lane) => lane.missingCases > 0 && !lane.told.late).sort((a, b) => a.reach - b.reach);
  if (late.length === 0) return null;
  const pallets = late.reduce((sum, lane) => sum + lane.ghosts.reduce((n, ghost) => n + ghost.pallets, 0), 0);
  const ids = late.map((lane) => lane.size.id);
  const loadable = late.filter((lane) => 'plan' in loadNext(plan, lane.size.id));
  const next = `the next truck on ${day(plan.nextDay)}`;

  if (loadable.length > 0) {
    return {
      topic: 'covered',
      text:
        late.length === 1
          ? `Size ${ids[0]} needs ${morePallets(pallets)} to last until the next truck.`
          : `${late.length} sizes run out before the next truck. They need ${morePallets(pallets)}.`,
      detail: 'Tap a dashed pallet in a row to load it, or let me load them all.',
      steps: [{ label: late.length === 1 ? 'Load what it needs' : 'Fill the gaps', step: { do: 'fill' } }],
      sizes: ids,
    };
  }

  // The yard still has it, but the truck has no room.
  const wanted = late.find((lane) => canStillLoad(plan, view, lane.size.id));
  if (wanted) {
    const spare = sparePallet(plan, view);
    const spareSize = plan.pallets.find((p) => p.id === spare)?.parts[0].size;
    const works = spare && 'plan' in loadNext(takeOff(plan, spare), wanted.size.id);
    return {
      topic: 'covered',
      text: `The truck is full, but size ${wanted.size.id} still doesn't last until ${next}.`,
      detail: works
        ? `One pallet of ${spareSize} is only there to fill the truck. Give its spot to ${wanted.size.id}.`
        : 'Every pallet on the truck is needed. Plan a second truck, or tell your customers early.',
      steps: works
        ? [
            {
              label: `Swap a ${spareSize} for a ${wanted.size.id}`,
              step: { do: 'trade', palletId: spare, size: wanted.size.id },
            },
          ]
        : [{ label: 'My customers know', step: { do: 'tell', when: 'late', sizes: [wanted.size.id] } }],
      sizes: [wanted.size.id],
    };
  }

  const helped = late
    .map((lane) => ({ lane, choices: standIns(plan, lane.size.id, 'next', view).slice(0, 2) }))
    .find(({ choices }) => choices.length > 0);
  if (helped) {
    const { size } = helped.lane;
    return {
      topic: 'covered',
      text: `No grower has more ${size.id}s, and they run out before the next truck.`,
      detail: `Sell another size to those customers until ${next}, and load more of that one.`,
      steps: helped.choices.map((use) => ({
        label: `Sell ${use}s instead`,
        step: { do: 'swap', size: size.id, use, until: 'next' },
      })),
      sizes: ids,
    };
  }
  return {
    topic: 'covered',
    text: `No grower has more ${list(ids.map((id) => `${id}s`))}, and they run out before the next truck.`,
    detail: `${late.reduce((sum, lane) => sum + Math.round(lane.missingCases), 0)} cases short, and no other size can fill in. Tell your customers early, or find another grower.`,
    steps: [{ label: 'My customers know', step: { do: 'tell', when: 'late', sizes: ids } }],
    sizes: ids,
  };
}

function fullAdvice(plan: Plan, view: View): Advice | null {
  const { load } = view;
  if (load.open.length > 0) {
    const pallet = load.open[0];
    const partner = bestPartner(plan, pallet, view);
    const sizes = pallet.parts.map((part) => part.size);
    return {
      topic: 'full',
      text:
        load.open.length === 1
          ? `The pallet with ${list(sizes)} still has room on top.`
          : `${load.open.length} pallets still have room on top.`,
      detail: partner
        ? `You pay for the whole pallet spot. ${partner}s fit on top and sell in time.`
        : 'Nothing fits on top without getting old. Send it like this, or take it off.',
      steps: partner
        ? [{ label: `Put ${partner}s on top`, step: { do: 'finish', palletId: pallet.id } }]
        : [{ label: 'Take it off', step: { do: 'takeOff', palletIds: [pallet.id] } }],
      sizes: partner ? [partner] : sizes,
    };
  }
  if (load.free > 0) {
    const best = extras(plan, view)[0];
    if (!best) return null;
    return {
      topic: 'full',
      text: `${count(load.free, 'spot')} left on the ${plan.vehicle.kind}.`,
      detail: `An empty spot costs the same as a full one. ${best.size}s go quickest: one more pallet is sold by ${dayLabel(plan.today, lastDayOf(best.reach))}.`,
      steps: [{ label: load.free === 1 ? 'Fill the spot' : 'Fill the spots', step: { do: 'topUp' } }],
      sizes: [best.size],
    };
  }
  return null;
}

function freshAdvice(plan: Plan, view: View): Advice | null {
  const old = view.lanes.filter((lane) => lane.oldCases > 0).sort((a, b) => b.oldCases - a.oldCases);
  if (old.length === 0) return null;
  const { size } = old[0];
  const { blocks } = laneOf(view, size.id);
  const loaded = blocks.find((block) => block.kind === 'load' && block.oldCases > 0);
  const day = (n: number) => dayLabel(plan.today, n);

  if (loaded?.palletId && !blocks.some((block) => block.kind !== 'load' && block.oldCases > 0)) {
    return {
      topic: 'fresh',
      text: `You load more ${size.id}s than you can sell in time.`,
      detail: `They sell slowly, so the last ones are too old from ${day(lastDayOf(loaded.oldFrom ?? 0) + 1)}.`,
      steps: [{ label: `Take one ${size.id} off`, step: { do: 'takeOff', palletIds: [loaded.palletId] } }],
      sizes: [size.id],
    };
  }

  const sale = saveOld(plan, size.id);
  if (!sale) return null;
  const share = sale.cases / casesPerPallet(size);
  const unit = packOf(size).id === 'box' ? 'boxes' : 'trays';
  return {
    topic: 'fresh',
    text: `${sale.cases} ${unit} of ${size.id} get too old after ${day(lastDayOf(sale.before))}.`,
    detail: `That is ${share < 0.95 ? 'part of a pallet' : palletCount(share)}. Call a customer and sell them before then.`,
    steps: [
      {
        label: `Plan an extra sale of ${sale.cases}`,
        step: { do: 'extraSale', size: size.id, day: Math.min(1, sale.before - 1), cases: sale.cases },
      },
    ],
    sizes: [size.id],
  };
}

/** Without sales there is nothing to plan for. */
function startAdvice(view: View): Advice | null {
  if (view.lanes.some((lane) => lane.demand.some((cases) => cases > 0))) return null;
  const hasFruit = view.lanes.some((lane) => lane.blocks.length > 0);
  return {
    topic: 'covered',
    text: hasFruit ? 'Now fill in what you sell in a day.' : 'Start with your own numbers.',
    detail: hasFruit
      ? 'Then every pallet gets its real length: the days it lasts.'
      : 'What you have, what you sell in a day, and what your growers have ready. The picture follows.',
    steps: [{ label: 'Fill in the numbers', step: { do: 'numbers' } }],
    sizes: [],
  };
}

function doneAdvice(plan: Plan, view: View): Advice {
  const { free, locked, used } = view.load;
  if (used === 0) {
    return {
      topic: 'done',
      text: `You need no ${plan.vehicle.kind} this time.`,
      detail: `What you have lasts until the next one on ${dayLabel(plan.today, plan.nextDay)}, and more would get too old.`,
      steps: [],
      sizes: [],
    };
  }
  const order: Advice['steps'] = [{ label: 'See the order', step: { do: 'order' } }];
  if (free > 0) {
    return {
      topic: 'done',
      text: `Good to go with ${count(free, 'empty spot')}.`,
      detail: 'Anything more would get too old. An empty spot costs less than fruit you throw away.',
      steps: order,
      sizes: [],
    };
  }
  return {
    topic: 'done',
    text: 'Full truck, every size covered, nothing too old.',
    detail:
      locked > 0
        ? `${count(locked, 'spot stays', 'spots stay')} empty, because the ${plan.vehicle.kind} is at its weight limit. Send the order.`
        : 'It does not get better than this. Send the order.',
    steps: order,
    sizes: [],
  };
}

/** Advice on one goal, or on the first goal that is not met yet. */
export function advise(plan: Plan, topic?: Topic, view = derive(plan)): Advice {
  const start = startAdvice(view);
  if (start) return start;
  if (topic === 'covered') {
    return (
      coveredAdvice(plan, view) ?? {
        topic,
        text: 'Every size lasts until the next truck.',
        detail: 'No empty shelves at your customers.',
        steps: [],
        sizes: [],
      }
    );
  }
  if (topic === 'full') {
    const { free, locked, used, spots } = view.load;
    return (
      fullAdvice(plan, view) ?? {
        topic,
        text: free > 0 ? `${count(free, 'spot')} left, but nothing more sells in time.` : `The ${plan.vehicle.kind} is full.`,
        detail:
          locked > 0
            ? `${used} of ${spots} spots are used. Kiwi is heavy: the ${plan.vehicle.kind} is at its weight limit.`
            : free > 0
              ? 'An empty spot costs less than fruit you throw away.'
              : `All ${spots} spots are used.`,
        steps: [],
        sizes: [],
      }
    );
  }
  if (topic === 'fresh') {
    return (
      freshAdvice(plan, view) ?? {
        topic,
        text: 'Everything sells before it gets too old.',
        detail: 'Nothing to throw away.',
        steps: [],
        sizes: [],
      }
    );
  }
  return coveredAdvice(plan, view) ?? fullAdvice(plan, view) ?? freshAdvice(plan, view) ?? doneAdvice(plan, view);
}
