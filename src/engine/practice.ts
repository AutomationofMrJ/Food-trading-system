import { SIZES, TRUCK } from './catalog';
import type { Arrival, Customer, Grower, Plan, SizeId } from './types';

/**
 * Practice levels. Each one teaches a single idea on a small truck,
 * and is solved when all three goals are met.
 */
export interface Level {
  id: string;
  title: string;
  /** What to do, in one or two short sentences. */
  mission: string;
  /** What you just learned. Shown when the level is solved. */
  lesson: string;
  create: (today: string) => Plan;
}

type PerSize = Record<SizeId, number>;

interface Setup {
  /** Cases sold per day. The order of the sizes is the order of the rows. */
  perDay: PerSize;
  /** How many days the fruit in store lasts. */
  stockDays: PerSize;
  /** Pallets ready per grower. */
  ready: Record<string, PerSize>;
  land: number;
  next: number;
  shelf: number;
  rows: number;
  maxKg?: number;
  arrivals?: Arrival[];
  /** Share of sales that go to the supermarket, for the promo. */
  supermarket?: number;
  promo?: boolean;
}

const GROWERS: Record<string, Pick<Grower, 'name' | 'place'>> = {
  nikos: { name: 'Nikos', place: 'Katerini' },
  eleni: { name: 'Eleni', place: 'Veria' },
};

function build(today: string, setup: Setup): Plan {
  const { perDay, stockDays, supermarket = 0.5 } = setup;
  const share = (part: number): PerSize =>
    Object.fromEntries(Object.entries(perDay).map(([id, cases]) => [id, Math.round(cases * part)]));
  const customers: Customer[] = [
    { id: 'super', name: 'Supermarkets', perDay: share(supermarket) },
    { id: 'market', name: 'Market traders', perDay: share(1 - supermarket) },
  ];
  return {
    today,
    sample: true,
    sizes: SIZES.filter((size) => perDay[size.id]),
    stock: Object.fromEntries(
      Object.entries(stockDays).map(([id, days]) => [id, [{ cases: Math.round(perDay[id] * days), landed: 0 }]]),
    ),
    arrivals: setup.arrivals ?? [],
    customers,
    growers: Object.entries(setup.ready).map(([id, ready]) => ({ id, ...GROWERS[id], ready })),
    skipped: [],
    vehicle: { ...TRUCK, name: 'Small truck', rows: setup.rows, maxKg: setup.maxKg ?? TRUCK.maxKg },
    landDay: setup.land,
    nextDay: setup.next,
    spareDays: 1,
    shelfDays: setup.shelf,
    pallets: [],
    extraSales: [],
    swaps: {},
    told: { early: {}, late: {} },
    whatIf: setup.promo ? { promo: setup.land } : {},
    seq: 1,
  };
}

export const LEVELS: Level[] = [
  {
    id: 'gaps',
    title: 'Close the gaps',
    mission: 'Three sizes run out before the next truck. Pull every row into the green.',
    lesson: 'One block is one pallet, and its length is how long it lasts. A quick seller needs more pallets for the same days.',
    create: (today) =>
      build(today, {
        perDay: { '27': 160, '30': 240, '33': 120 },
        stockDays: { '27': 3.5, '30': 4, '33': 6.5 },
        ready: { nikos: { '27': 5, '30': 6, '33': 4 } },
        land: 3,
        next: 7,
        shelf: 8,
        rows: 4,
      }),
  },
  {
    id: 'bin',
    title: 'Fill the truck, not the bin',
    mission: 'Close the gaps, then fill the last spots. Watch out for fruit that gets too old.',
    lesson: 'Fill empty spots with your quickest sellers. A slow size on a half-empty truck ends up in the bin.',
    create: (today) =>
      build(today, {
        perDay: { '25': 30, '30': 240, '33': 160 },
        stockDays: { '25': 8.5, '30': 5, '33': 5 },
        ready: { nikos: { '25': 4, '30': 8, '33': 6 } },
        land: 3,
        next: 7,
        shelf: 9,
        rows: 4,
      }),
  },
  {
    id: 'share',
    title: 'Share a pallet',
    mission: 'Sizes 23 and 25 sell slowly. A full pallet of either gets too old. Let them share one.',
    lesson: 'Two slow sizes with the same packing fit on one pallet. You pay for one spot and nothing gets old.',
    create: (today) =>
      build(today, {
        perDay: { '23': 24, '25': 30, '30': 240 },
        stockDays: { '23': 4, '25': 4.5, '30': 5 },
        ready: { eleni: { '23': 2, '25': 2, '30': 6 } },
        land: 3,
        next: 7,
        shelf: 7,
        rows: 2,
      }),
  },
  {
    id: 'heavy',
    title: 'Heavy fruit',
    mission: 'Cover every size. Keep an eye on the weight: this truck is full before its floor is.',
    lesson: 'Kiwi is heavy. Boxes of 10 kg weigh more per pallet than trays, so a truck can be full with spots to spare.',
    create: (today) =>
      build(today, {
        perDay: { '30': 240, '36': 80, '39': 40 },
        stockDays: { '30': 5, '36': 4, '39': 6 },
        ready: { nikos: { '30': 6, '36': 6, '39': 4 } },
        land: 3,
        next: 7,
        shelf: 9,
        rows: 5,
        maxKg: 8500,
      }),
  },
  {
    id: 'promo',
    title: 'Promo week',
    mission: 'The supermarkets run a promo on 30 and 33. One grower alone cannot fill it, so use both.',
    lesson: 'In a promo the same pallet is gone much sooner, so its block gets shorter. Order early, and from more than one grower.',
    create: (today) =>
      build(today, {
        perDay: { '27': 80, '30': 200, '33': 160 },
        stockDays: { '27': 5, '30': 4.5, '33': 5 },
        ready: { nikos: { '27': 1, '30': 3, '33': 2 }, eleni: { '27': 2, '30': 3, '33': 3 } },
        land: 3,
        next: 7,
        shelf: 9,
        rows: 5,
        supermarket: 0.6,
        promo: true,
      }),
  },
  {
    id: 'early',
    title: 'Out too early',
    mission: 'Size 27 is sold out before your truck lands. No pallet can fix that. What can?',
    lesson: 'You cannot load yourself out of days that come before the truck. Sell the size next to it, and tell the customer first.',
    create: (today) =>
      build(today, {
        perDay: { '27': 80, '30': 160, '33': 80 },
        stockDays: { '27': 2.5, '30': 4, '33': 6 },
        ready: { nikos: { '27': 3, '30': 5, '33': 3 } },
        arrivals: [{ id: 'coming', day: 2, cases: { '30': 240 } }],
        land: 4,
        next: 8,
        shelf: 9,
        rows: 3,
      }),
  },
];
