import { describe, expect, it } from 'vitest';
import { dateOfDay, dayLabel, lastDayOf, sellingDaysBetween, toIso } from '../src/engine/calendar';
import { CONTAINER, casesPerPallet, fullPalletKg, packOf } from '../src/engine/catalog';
import { type Advice, advise, palletsText } from '../src/engine/coach';
import { createDemo } from '../src/engine/demo';
import { derive, laneOf } from '../src/engine/derive';
import { Flow } from '../src/engine/flow';
import { casesOf, freeLayersOf, layersOf, leftOf, put, sizeOf } from '../src/engine/load';
import { orderText, ordersOf } from '../src/engine/order';
import {
  extras,
  fillGaps,
  goalsOf,
  loadNext,
  pullTo,
  saveOld,
  skipGrower,
  standIns,
  swap,
  topUp,
  unloadLast,
} from '../src/engine/planner';
import { LEVELS } from '../src/engine/practice';
import { moveTo, order } from '../src/engine/time';
import type { Plan } from '../src/engine/types';
import { follow as followStep } from '../src/state/actions';

const TODAY = '2026-12-30'; // a Wednesday
const demo = () => createDemo(TODAY);
const empty = (): Plan => ({ ...demo(), pallets: [] });

/** Do what the coach's first button does. */
function follow(plan: Plan, advice: Advice): Plan {
  const step = advice.steps[0]?.step;
  if (!step || step.do === 'order' || step.do === 'numbers') return plan;
  const outcome = followStep(plan, step);
  return 'plan' in outcome ? outcome.plan : plan;
}

describe('calendar', () => {
  it('skips Sundays', () => {
    expect(dayLabel(TODAY, 0)).toBe('Wed 30 Dec');
    expect(dayLabel(TODAY, 3)).toBe('Sat 2 Jan');
    expect(dayLabel(TODAY, 4)).toBe('Mon 4 Jan');
  });

  it('starts on Monday when today is a Sunday', () => {
    expect(dayLabel('2027-01-03', 0)).toBe('Mon 4 Jan');
  });

  it('counts selling days as the reverse of adding them', () => {
    for (let day = 0; day < 40; day++) {
      expect(sellingDaysBetween(TODAY, toIso(dateOfDay(TODAY, day)))).toBe(day);
    }
    expect(sellingDaysBetween(TODAY, '2026-12-01')).toBe(0);
  });

  it('names the day stock runs out', () => {
    expect(lastDayOf(4.5)).toBe(4);
    expect(lastDayOf(5)).toBe(4);
    expect(lastDayOf(0)).toBe(0);
  });
});

describe('flow', () => {
  const flow = new Flow([10, 0, 20, 20, 0, 0, 5, 5]);

  it('adds up sales between two moments', () => {
    expect(flow.between(0, 3)).toBe(30);
    expect(flow.between(2.5, 3.5)).toBe(20);
    expect(flow.between(3, 1)).toBe(0);
  });

  it('finds the moment a pile is gone', () => {
    expect(flow.goneBy(0, 10)).toBe(1);
    expect(flow.goneBy(0, 20)).toBe(2.5);
    expect(flow.goneBy(1, 10)).toBe(2.5);
    expect(flow.goneBy(0, 1000)).toBe(Infinity);
    expect(new Flow([0, 0]).goneBy(0, 1)).toBe(Infinity);
  });
});

describe('lanes', () => {
  it('sells every case once, oldest first, without overlaps', () => {
    const plan = topUp(fillGaps(demo()));
    for (const lane of derive(plan).lanes) {
      const own = lane.blocks.filter((block) => block.kind !== 'swap');
      const supply =
        plan.stock[lane.size.id].reduce((sum, lot) => sum + lot.cases, 0) +
        plan.arrivals.reduce((sum, arrival) => sum + (arrival.cases[lane.size.id] ?? 0), 0) +
        plan.pallets.reduce(
          (sum, pallet) =>
            sum +
            pallet.parts
              .filter((part) => part.size === lane.size.id)
              .reduce((n, part) => n + part.layers * packOf(lane.size).casesPerLayer, 0),
          0,
        );
      expect(own.reduce((sum, block) => sum + block.cases, 0)).toBeCloseTo(supply, 6);
      const flow = new Flow(lane.demand);
      own.forEach((block, i) => {
        expect(flow.between(block.start, block.end)).toBeCloseTo(block.cases, 6);
        if (i > 0) {
          expect(block.start).toBeGreaterThanOrEqual(own[i - 1].end - 1e-9);
          expect(block.landed).toBeGreaterThanOrEqual(own[i - 1].landed);
        }
      });
    }
  });

  it('tells the story of the sample day', () => {
    const view = derive(empty());
    const early = view.lanes.filter((lane) => lane.early.length > 0).map((lane) => lane.size.id);
    const old = view.lanes.filter((lane) => lane.oldCases > 0).map((lane) => lane.size.id);
    expect(early).toEqual(['27']);
    expect(laneOf(view, '27').early[0].start).toBeCloseTo(4.5, 6);
    expect(laneOf(view, '27').early[0].cases).toBeCloseTo(240, 6);
    expect(old).toEqual(['39']);
    expect(laneOf(view, '39').covered).toBe(true);
  });

  it('asks slow sizes for part of a pallet, fast sizes for full ones', () => {
    const view = derive(empty());
    expect(laneOf(view, '42').ghosts.map((ghost) => ghost.pallets)).toEqual([0.5]);
    expect(laneOf(view, '23').ghosts.map((ghost) => ghost.pallets)).toEqual([0.5]);
    expect(laneOf(view, '27').ghosts.map((ghost) => ghost.pallets)).toEqual([1, 1, 1, 1, 1]);
  });

  it('shortens blocks when sales go up', () => {
    const before = laneOf(derive(demo()), '30');
    const after = laneOf(derive({ ...demo(), whatIf: { promo: 6 } }), '30');
    expect(after.reach).toBeLessThan(before.reach);
    expect(after.missingCases).toBeGreaterThan(before.missingCases);
  });

  it('copes with a size nobody buys', () => {
    const plan = demo();
    const customers = plan.customers.map((customer) => ({ ...customer, perDay: { ...customer.perDay, '39': 0 } }));
    const lane = laneOf(derive({ ...plan, customers }), '39');
    expect(lane.covered).toBe(true);
    expect(lane.reach).toBe(Infinity);
    expect(lane.oldCases).toBe(560);
  });
});

describe('truck', () => {
  it('runs out of weight before it runs out of floor', () => {
    let plan: Plan = { ...empty(), growers: [{ ...empty().growers[0], ready: { '30': 40, '36': 40 } }] };
    const world = derive(plan).world;
    for (let i = 0; i < 30; i++) {
      const result = put(plan, world, '36', 10);
      if ('refused' in result) {
        expect(result.refused).toBe('too-heavy');
        break;
      }
      plan = result.plan;
    }
    const { load } = derive(plan);
    expect(load.used).toBe(20);
    expect(load.free).toBe(0);
    expect(load.locked).toBe(6);
    expect(load.full).toBe(true);
    expect(load.kg).toBeLessThanOrEqual(load.maxKg);
  });

  it('takes 26 pallets of trays', () => {
    let plan: Plan = { ...empty(), growers: [{ ...empty().growers[0], ready: { '30': 40 } }] };
    for (let i = 0; i < 26; i++) {
      const result = put(plan, derive(plan).world, '30', 30);
      if ('refused' in result) throw new Error(result.refused);
      plan = result.plan;
    }
    expect(put(plan, derive(plan).world, '30', 30)).toEqual({ refused: 'no-spot' });
    expect(derive(plan).load.locked).toBe(0);
  });

  it('never loads more than a grower has', () => {
    let plan = empty();
    for (let i = 0; i < 10; i++) {
      const result = put(plan, derive(plan).world, '23', 30);
      if ('refused' in result) {
        expect(result.refused).toBe('none-left');
        break;
      }
      plan = result.plan;
    }
    expect(plan.pallets).toHaveLength(2);
  });

  it('puts half pallets of the same packing together, never trays on boxes', () => {
    let plan = empty();
    for (const [size, layers] of [['23', 15], ['42', 5], ['25', 15], ['36', 5]] as const) {
      const result = put(plan, derive(plan).world, size, layers);
      if ('refused' in result) throw new Error(result.refused);
      plan = result.plan;
    }
    expect(plan.pallets.map((pallet) => pallet.parts.map((part) => part.size))).toEqual([['23', '25'], ['42', '36']]);
    expect(derive(plan).load.open).toHaveLength(0);
  });
});

describe('planner', () => {
  it('fills every gap without waste, within the yard and the truck', () => {
    const plan = fillGaps(empty());
    const view = derive(plan);
    expect(view.lanes.filter((lane) => lane.missingCases > 0).map((lane) => lane.size.id)).toEqual([]);
    expect(view.load.open).toHaveLength(0);
    expect(view.lanes.flatMap((lane) => lane.blocks).filter((b) => b.kind === 'load' && b.oldCases > 0)).toEqual([]);
    for (const yard of Object.values(leftOf(plan, view.world))) {
      for (const pallets of Object.values(yard)) expect(pallets).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('shares pallets between the slow sizes', () => {
    const mixed = fillGaps(empty()).pallets.filter((pallet) => pallet.parts.length > 1);
    expect(mixed.map((pallet) => pallet.parts.map((part) => part.size).sort())).toEqual(
      expect.arrayContaining([expect.arrayContaining(['23']), expect.arrayContaining(['42'])]),
    );
  });

  it('fills the last spots with quick sellers until the truck is full', () => {
    const plan = topUp(fillGaps(empty()));
    const view = derive(plan);
    expect(view.load.full).toBe(true);
    expect(view.load.used + view.load.locked).toBe(26);
    expect(view.load.kg).toBeLessThanOrEqual(22000);
    expect(view.lanes.flatMap((lane) => lane.blocks).filter((b) => b.kind === 'load' && b.oldCases > 0)).toEqual([]);
  });

  it('offers the quickest seller first as an extra', () => {
    const list = extras(fillGaps(empty()));
    expect(list.length).toBeGreaterThan(1);
    expect([...list].sort((a, b) => a.reach - b.reach)).toEqual(list);
  });

  it('lets a neighbouring size fill in before the truck lands', () => {
    const plan = empty();
    const choices = standIns(plan, '27', 'landing');
    expect(choices.length).toBeGreaterThan(0);
    const before = derive(plan);
    const after = derive(swap(plan, '27', choices[0]));
    expect(laneOf(after, '27').early).toEqual([]);
    const flow = new Flow(laneOf(before, choices[0]).demand);
    const used = flow.between(laneOf(after, choices[0]).reach, laneOf(before, choices[0]).reach);
    expect(used).toBeCloseTo(240, 6);
  });

  it('never lets a stand-in need a stand-in', () => {
    let plan = swap(empty(), '27', '30');
    plan = swap(plan, '30', '33');
    expect(plan.swaps).toEqual({ '30': { use: '33', until: 'landing' } });
    plan = swap(plan, '30', null);
    expect(plan.swaps).toEqual({});
  });

  it('finds the extra sale that saves old fruit', () => {
    const sale = saveOld(empty(), '39');
    expect(sale).not.toBeNull();
    const plan = { ...empty(), extraSales: [{ size: '39', day: 1, cases: sale?.cases ?? 0 }] };
    expect(laneOf(derive(plan), '39').oldCases).toBe(0);
    expect(saveOld(plan, '39')).toBeNull();
  });
});

describe('coach', () => {
  it('leads from the opening screen to a perfect truck in a handful of taps', () => {
    let plan = demo();
    const said: string[] = [];
    for (let i = 0; i < 12; i++) {
      const advice = advise(plan);
      said.push(advice.text);
      if (advice.topic === 'done') break;
      const next = follow(plan, advice);
      expect(next, `stuck on: ${advice.text}`).not.toBe(plan);
      plan = next;
    }
    expect(said.at(-1)).toBe('Full truck, every size covered, nothing too old.');
    expect(said.length).toBeLessThanOrEqual(7);
    expect(goalsOf(plan).met).toBe(3);
  });

  it('reaches a clear verdict under every what-if, alone and combined', () => {
    const ids = ['promo', 'quiet', 'late', 'crop'] as const;
    for (let mask = 1; mask < 16; mask++) {
      let plan = demo();
      ids.forEach((id, i) => {
        if (mask & (1 << i)) plan = { ...plan, whatIf: { ...plan.whatIf, [id]: id === 'promo' ? plan.landDay : 0 } };
      });
      const said: string[] = [];
      for (let i = 0; i < 16; i++) {
        const advice = advise(plan);
        said.push(advice.text);
        if (advice.topic === 'done') break;
        const next = follow(plan, advice);
        if (next === plan) break;
        plan = next;
        expect(derive(plan).load.kg).toBeLessThanOrEqual(plan.vehicle.maxKg);
      }
      expect(new Set(said).size, `repeats itself:\n${said.join('\n')}`).toBe(said.length);
      expect(advise(plan).topic, said.join('\n')).toBe('done');
    }
  });

  it('spots pallets a grower cannot deliver after all', () => {
    const plan: Plan = { ...demo(), whatIf: { crop: 0 } };
    const advice = advise(plan);
    expect(advice.text).toBe("Nikos can't deliver 3 pallets of 30 that are on the truck.");
    const after = follow(plan, advice);
    expect(after.pallets).toHaveLength(plan.pallets.length - 3);
    expect(goalsOf(plan).full.ok).toBe(false);
  });

  it('only calls customers when no other size can fill in, and warns again when it gets worse', () => {
    const late: Plan = { ...demo(), whatIf: { late: 0 } };
    let plan = late;
    for (let i = 0; i < 5 && advise(plan).steps[0]?.step.do !== 'tell'; i++) plan = follow(plan, advise(plan));
    const call = advise(plan);
    expect(call.steps[0].step.do).toBe('tell');
    plan = follow(plan, call);
    expect(derive(plan).lanes.every((lane) => lane.early.length === 0 || lane.told.early)).toBe(true);
    const worse: Plan = { ...plan, arrivals: plan.arrivals.map((arrival) => ({ ...arrival, day: arrival.day + 1 })) };
    expect(derive(worse).lanes.some((lane) => lane.early.length > 0 && !lane.told.early)).toBe(true);
  });

  it('writes pallets the way people say them', () => {
    expect([0.5, 1, 1.5, 3, 2.8].map(palletsText)).toEqual(['½', '1', '1½', '3', '2.8']);
  });
});

describe('order', () => {
  it('adds up to exactly what is on the truck', () => {
    const plan = topUp(fillGaps(demo()));
    const orders = ordersOf(plan);
    expect(orders.reduce((sum, o) => sum + o.pallets.length, 0)).toBe(plan.pallets.length);
    expect(orders.reduce((sum, o) => sum + o.cases, 0)).toBe(
      plan.pallets.reduce((sum, pallet) => sum + casesOf(plan, pallet), 0),
    );
    for (const o of orders) {
      const listed =
        o.full.reduce((sum, line) => sum + line.cases, 0) +
        o.mixed.reduce((sum, line) => sum + line.parts.reduce((n, part) => n + part.cases, 0), 0);
      expect(listed).toBe(o.cases);
      expect(orderText(plan, o)).toContain(`${o.pallets.length} pallet`);
      expect(orderText(plan, o)).toContain('Wed 6 Jan');
    }
  });
});

describe('time', () => {
  const steady = () => swap(topUp(fillGaps(demo())), '27', '30');

  it('puts the ordered truck on the road and plans the next one', () => {
    const plan = steady();
    const next = order(plan);
    expect(next.pallets).toEqual([]);
    expect(next.landDay).toBe(12);
    expect(next.nextDay).toBe(18);
    const before = derive(plan).lanes.map((lane) => lane.reach);
    const after = derive(next).lanes.map((lane) => lane.reach);
    after.forEach((reach, i) => expect(reach).toBeCloseTo(before[i], 6));
  });

  it('keeps the same future after a few days pass', () => {
    const plan = order(steady());
    for (const days of [1, 2, 3, 5]) {
      const later = moveTo(plan, toIso(dateOfDay(TODAY, days)));
      const before = derive(plan);
      const after = derive(later);
      expect(later.landDay).toBe(12 - days);
      for (const lane of after.lanes) {
        const was = laneOf(before, lane.size.id);
        // Whole cases only, so allow one case of rounding.
        expect(Math.abs(lane.reach + days - was.reach)).toBeLessThan(0.15);
      }
    }
  });

  it('treats a truck that is overdue as landed', () => {
    const later = moveTo(steady(), toIso(dateOfDay(TODAY, 8)));
    expect(later.pallets).toEqual([]);
    expect(later.landDay).toBe(4);
    expect(derive(later).lanes.every((lane) => lane.reach > 4)).toBe(true);
  });
});

describe('container', () => {
  it('fills all 20 spots without hitting the weight limit', () => {
    const plan = topUp(fillGaps({ ...empty(), vehicle: CONTAINER }));
    const { load } = derive(plan);
    expect(load.spots).toBe(20);
    expect(load.used).toBe(20);
    expect(load.locked).toBe(0);
  });
});

it('keeps pallet facts consistent', () => {
  const plan = demo();
  expect(casesPerPallet(sizeOf(plan, '30'))).toBe(240);
  expect(casesPerPallet(sizeOf(plan, '36'))).toBe(100);
  expect(Math.round(fullPalletKg(sizeOf(plan, '30')))).toBe(817);
  expect(Math.round(fullPalletKg(sizeOf(plan, '36')))).toBe(1085);
  for (const pallet of topUp(fillGaps(plan)).pallets) {
    expect(freeLayersOf(plan, pallet)).toBeGreaterThanOrEqual(0);
    expect(layersOf(pallet)).toBeGreaterThan(0);
  }
});

describe('pulling a row', () => {
  const pallets30 = (plan: Plan) => plan.pallets.filter((pallet) => pallet.parts[0].size === '30').length;

  it('snaps to whole pallets, forward and back', () => {
    const start = demo();
    const { reach } = laneOf(derive(start), '30');
    const oneLonger = laneOf(derive(pullTo(start, '30', reach + 1).plan), '30').reach;
    expect(pullTo(start, '30', reach + 0.1).plan).toBe(start);
    expect(oneLonger).toBeGreaterThan(reach);

    const far = pullTo(start, '30', 14).plan;
    expect(Math.abs(laneOf(derive(far), '30').reach - 14)).toBeLessThan(0.7);
    expect(pallets30(pullTo(far, '30', reach).plan)).toBe(pallets30(start));
  });

  it('never goes below what is already bought', () => {
    const { plan } = pullTo(demo(), '30', 0);
    expect(pallets30(plan)).toBe(0);
    expect(laneOf(derive(plan), '30').reach).toBeGreaterThan(0);
  });

  it('says why it stops', () => {
    expect(pullTo(demo(), '27', 60).refused).toBe('none-left');
    const full = topUp(fillGaps(demo()));
    expect(pullTo(full, '30', 60).refused).toBe('too-heavy');
  });

  it('takes only its own layers off a shared pallet', () => {
    const start = LEVELS[2].create(TODAY);
    const shared = fillGaps(start);
    const mixed = shared.pallets.find((pallet) => pallet.parts.length === 2)!;
    const after = unloadLast(shared, '23').pallets.find((pallet) => pallet.id === mixed.id)!;
    expect(after.parts.map((part) => part.size)).toEqual(['25']);
  });
});

describe('leaving a grower out', () => {
  it('takes their pallets off and stops loading from them', () => {
    const plan = topUp(fillGaps(skipGrower(demo(), 'eleni', true)));
    expect(plan.pallets.length).toBeGreaterThan(0);
    expect(plan.pallets.every((pallet) => pallet.grower === 'nikos')).toBe(true);
    const back = topUp(fillGaps(skipGrower(plan, 'eleni', false)));
    expect(back.pallets.some((pallet) => pallet.grower === 'eleni')).toBe(true);
  });
});

describe('practice', () => {
  it.each(LEVELS.map((level) => [level.title, level] as const))('%s starts unsolved and can be solved', (_, level) => {
    let plan = level.create(TODAY);
    expect(goalsOf(plan).met).toBeLessThan(3);
    for (let guard = 0; guard < 12 && advise(plan).topic !== 'done'; guard++) plan = follow(plan, advise(plan));
    expect(goalsOf(plan).met).toBe(3);
  });

  it('teaches one thing at a time: old fruit in store never gets in the way', () => {
    for (const level of LEVELS) {
      expect(derive(level.create(TODAY)).lanes.every((lane) => lane.oldCases === 0)).toBe(true);
    }
  });

  it('level 2 is a trap: one more slow pallet gets too old', () => {
    const plan = LEVELS[1].create(TODAY);
    const result = loadNext(plan, '25');
    expect('plan' in result && laneOf(derive(result.plan), '25').oldCases).toBeGreaterThan(0);
  });

  it('level 4 is full by weight before the floor is full', () => {
    const { load } = derive(fillGaps(LEVELS[3].create(TODAY)));
    expect(load.full).toBe(true);
    expect(load.locked).toBeGreaterThan(0);
  });

  it('level 5 needs both growers', () => {
    const start = LEVELS[4].create(TODAY);
    const alone = fillGaps({ ...start, growers: start.growers.slice(0, 1) });
    expect(goalsOf(alone).covered.ok).toBe(false);
    const both = topUp(fillGaps(start));
    expect(new Set(both.pallets.map((pallet) => pallet.grower)).size).toBe(2);
  });
});
