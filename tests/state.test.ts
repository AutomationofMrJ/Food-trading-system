import { beforeEach, describe, expect, it } from 'vitest';
import { CONTAINER } from '../src/engine/catalog';
import { advise } from '../src/engine/coach';
import { createDemo } from '../src/engine/demo';
import { derive, laneOf } from '../src/engine/derive';
import { goalsOf } from '../src/engine/planner';
import type { Plan } from '../src/engine/types';
import { chooseVehicle, daysFor, dropExtra, moveTruck, sellExtra, toggleGrower, toggleWhatIf } from '../src/state/actions';
import {
  addArrival,
  addCustomer,
  addGrower,
  columnsOf,
  emptied,
  loadedOf,
  paste,
  removeColumn,
  renameColumn,
  repackSize,
  toNumber,
} from '../src/state/numbers';
import { openPlan, savePlan, saveSolvedLevels, solvedLevels } from '../src/state/storage';

const TODAY = '2026-12-30'; // a Wednesday
const demo = () => createDemo(TODAY);
const planOf = (outcome: { plan: Plan } | { refused: string }): Plan => {
  if ('refused' in outcome) throw new Error(outcome.refused);
  return outcome.plan;
};
const column = (plan: Plan, id: string) => columnsOf(plan).find((c) => c.id === id)!;

describe('typed numbers', () => {
  it('reads what European traders write', () => {
    expect(toNumber('1200')).toBe(1200);
    expect(toNumber('1.200')).toBe(1200);
    expect(toNumber('1,200')).toBe(1200);
    expect(toNumber('1 200')).toBe(1200);
    expect(toNumber('12.000.000')).toBe(12_000_000);
    expect(toNumber('2,5')).toBe(2.5);
    expect(toNumber('2.5')).toBe(2.5);
    expect(toNumber('')).toBe(0);
  });

  it('refuses what is not an amount', () => {
    for (const text of ['abc', '-5', '1.2.3', '12 trays', 'NaN', 'Infinity']) expect(toNumber(text)).toBeNull();
  });
});

describe('the table', () => {
  it('reads back what you put in, for every column', () => {
    let plan = addArrival(addGrower(addCustomer(demo())));
    columnsOf(plan).forEach((c, i) => (plan = c.set(plan, '30', i + 2)));
    columnsOf(plan).forEach((c, i) => expect(c.get(plan, '30')).toBe(i + 2));
  });

  it('keeps the cases when you change their age, and the age when you change the cases', () => {
    let plan = column(demo(), 'age').set(demo(), '27', 5);
    expect(column(plan, 'store').get(plan, '27')).toBe(480);
    plan = column(plan, 'store').set(plan, '27', 100);
    expect(column(plan, 'age').get(plan, '27')).toBe(5);
  });

  it('pastes a block from Excel to the right and down', () => {
    const { plan, cells } = paste(demo(), '10\t1\t1.200\r\n20\t2\t\r\n', 0, 0);
    expect(cells).toBe(6);
    expect(plan.sample).toBe(false);
    expect(plan.stock['23']).toEqual([{ cases: 10, landed: -1 }]);
    expect(plan.arrivals[0].cases['23']).toBe(1200);
    expect(plan.stock['25']).toEqual([{ cases: 20, landed: -2 }]);
    expect(plan.arrivals[0].cases['25']).toBe(0);
    expect(plan.stock['27']).toEqual(demo().stock['27']);
  });

  it('drops what falls off the table and skips words', () => {
    const last = columnsOf(demo()).length - 1;
    const { plan, cells } = paste(demo(), 'size\t99\n4\t99\n5\t99', 6, last);
    expect(cells).toBe(1);
    expect(plan.growers[1].ready['42']).toBe(4);
    expect(plan.growers[1].ready['39']).toBe(1);
  });

  it('leaves the plan alone when nothing in the paste is a number', () => {
    const start = demo();
    expect(paste(start, 'a\tb\nc\td', 0, 0)).toEqual({ plan: start, cells: 0 });
  });

  it('takes pallets off when their packing or grower changes', () => {
    const boxed = repackSize(demo(), '30', 'box');
    expect(loadedOf(demo(), '30')).toBe(3);
    expect(loadedOf(boxed, '30')).toBe(0);
    expect(loadedOf(boxed, '33')).toBe(2);
    const without = removeColumn(demo(), 'grower-nikos');
    expect(without.pallets.every((pallet) => pallet.grower === 'eleni')).toBe(true);
    expect(() => derive(without)).not.toThrow();
  });

  it('drops a stand-in that no longer has the same packing', () => {
    const plan = { ...demo(), swaps: { '27': { use: '30', until: 'landing' as const } } };
    expect(repackSize(plan, '30', 'box').swaps).toEqual({});
    expect(repackSize(plan, '27', 'box').swaps).toEqual({});
    expect(repackSize(plan, '33', 'box').swaps).toEqual(plan.swaps);
  });

  it('gives new columns their own id, also after one is removed', () => {
    let plan = addCustomer(addCustomer(demo()));
    plan = addCustomer(removeColumn(plan, `customer-${plan.customers.at(-2)!.id}`));
    const ids = plan.customers.map((customer) => customer.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(renameColumn(plan, `customer-${ids[0]}`, 'Jumbo').customers[0].name).toBe('Jumbo');
  });

  it('asks for sales first when the table is empty', () => {
    const blank = emptied(demo());
    expect(advise(blank).steps[0].step.do).toBe('numbers');
    expect(goalsOf(blank)).toMatchObject({ met: 0, covered: { of: 0, ok: false }, fresh: { of: 0, ok: false } });
    const stocked = column(blank, 'store').set(blank, '30', 500);
    expect(advise(stocked).text).toMatch(/what you sell/);
    const selling = column(stocked, 'customer-super').set(stocked, '30', 100);
    expect(advise(selling).steps[0]?.step.do).not.toBe('numbers');
    expect(goalsOf(selling).covered.of).toBe(1);
  });
});

describe('actions', () => {
  it('moves a late truck from the day you see, not from the day it was planned', () => {
    const late = planOf(toggleWhatIf(demo(), 'late'));
    const seen = (plan: Plan) => derive(plan).world.arrivals[0].day;
    expect(seen(late)).toBe(4);
    const moved = planOf(moveTruck(late, { arrival: 'coming' }, 5));
    expect(seen(moved)).toBe(5);
    expect(seen(planOf(toggleWhatIf(moved, 'late')))).toBe(3);
    expect(daysFor(late, { arrival: 'coming' })).toEqual([2, 8]);
  });

  it('keeps trucks in order when you drag one past another', () => {
    const plan = demo();
    expect(planOf(moveTruck(plan, 'land', 99)).landDay).toBe(plan.nextDay - 1);
    expect(planOf(moveTruck(plan, 'next', 0)).nextDay).toBe(plan.landDay + 1);
    expect(moveTruck(plan, 'land', plan.landDay)).toMatchObject({ plan });
  });

  it('says how many pallets do not fit in a smaller vehicle', () => {
    const plan = demo();
    const many = { ...plan, pallets: Array.from({ length: 23 }, (_, i) => ({ ...plan.pallets[0], id: `x${i}` })) };
    const outcome = chooseVehicle(many, 'container');
    expect(planOf(outcome).pallets).toHaveLength(CONTAINER.rows * 2);
    expect(outcome).toMatchObject({ text: expect.stringContaining('3 pallets did not fit') });
  });

  it('turns every what-if, grower and extra sale back to exactly where it was', () => {
    const plan = demo();
    for (const id of ['promo', 'late', 'quiet', 'crop'] as const) {
      expect(planOf(toggleWhatIf(planOf(toggleWhatIf(plan, id)), id))).toEqual(plan);
    }
    expect(planOf(dropExtra(planOf(sellExtra(plan, '39', 1, 40)), 0))).toEqual(plan);
    const without = planOf(toggleGrower(plan, 'eleni'));
    expect(derive(without).left.eleni).toEqual({});
    expect(planOf(toggleGrower(without, 'eleni')).skipped).toEqual([]);
  });
});

describe('storage', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    globalThis.localStorage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    } as Storage;
  });
  const own = (): Plan => ({ ...demo(), sample: false });

  it('opens the sample the first time, and your own plan after that', () => {
    expect(openPlan(TODAY)).toEqual({ plan: demo(), notice: null });
    savePlan(own());
    expect(openPlan(TODAY)).toEqual({ plan: own(), notice: null });
  });

  it('starts the sample fresh on a new day, but takes your own plan along', () => {
    savePlan(demo());
    expect(openPlan('2026-12-31').plan).toEqual(createDemo('2026-12-31'));
    savePlan(own());
    const { plan, notice } = openPlan('2027-01-02');
    expect(notice).toBe('Moved to Sat 2 Jan, minus the sales you expected. Do a quick count.');
    expect(plan.today).toBe('2027-01-02');
    expect(plan.landDay).toBe(3);
    // Three days of sales are gone, and the truck of 1 January has landed.
    const before = laneOf(derive(own()), '30').reach;
    expect(laneOf(derive(plan), '30').reach).toBeCloseTo(before - 3, 1);
    expect(plan.arrivals).toHaveLength(0);
  });

  it('says so when it counts a truck as landed that you never marked as ordered', () => {
    savePlan(own());
    const { plan, notice } = openPlan('2027-01-20');
    expect(plan.pallets).toEqual([]);
    expect(notice).toMatch(/Your planned truck counts as landed/);
    expect(plan.landDay).toBeGreaterThan(0);
  });

  it('survives broken or old data, and no storage at all', () => {
    for (const text of ['{', '42', 'null', '{"today":"2026-12-30"}', '[]']) {
      kept.set('kiwi-load-planner/v1', text);
      expect(openPlan(TODAY).plan).toEqual(demo());
    }
    globalThis.localStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(() => savePlan(own())).not.toThrow();
    expect(openPlan(TODAY).plan).toEqual(demo());
    expect(solvedLevels()).toEqual([]);
  });

  it('remembers solved levels', () => {
    saveSolvedLevels(['gaps', 'bin']);
    expect(solvedLevels()).toEqual(['gaps', 'bin']);
  });
});
