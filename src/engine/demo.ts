import { SIZES, TRUCK } from './catalog';
import { put } from './load';
import type { Lot, Plan, SizeId } from './types';
import { worldOf } from './world';

/**
 * A believable Wednesday at a kiwi importer. Made-up people and numbers, real pallet and truck facts.
 * Size 27 runs out before the truck lands, 39 is on its way to too old, 23 and 42 are too slow for full pallets.
 */

const lot = (cases: number, landed: number): Lot[] => [{ cases, landed }];

export function createDemo(today: string): Plan {
  const plan: Plan = {
    today,
    sample: true,
    sizes: SIZES,
    stock: {
      '23': lot(104, -4),
      '25': lot(270, -3),
      '27': lot(480, -3),
      '30': lot(560, -3),
      '33': lot(510, -3),
      '36': lot(138, -3),
      '39': lot(360, -4),
      '42': lot(35, -4),
    },
    arrivals: [
      {
        id: 'coming',
        day: 2,
        cases: { '23': 120, '25': 360, '27': 240, '30': 1200, '33': 1200, '36': 300, '39': 200, '42': 50 },
      },
    ],
    customers: [
      { id: 'super', name: 'Supermarkets', perDay: { '25': 20, '27': 60, '30': 130, '33': 90, '36': 10, '39': 10 } },
      { id: 'discount', name: 'Discounters', perDay: { '27': 20, '30': 50, '33': 70, '36': 30, '39': 18 } },
      {
        id: 'market',
        name: 'Market traders',
        perDay: { '23': 10, '25': 40, '27': 60, '30': 40, '33': 30, '36': 10, '39': 10 },
      },
      { id: 'horeca', name: 'Restaurants', perDay: { '23': 14, '25': 30, '27': 20, '36': 10, '42': 10 } },
    ],
    growers: [
      {
        id: 'nikos',
        name: 'Nikos',
        place: 'Katerini',
        ready: { '23': 1, '25': 3, '27': 3, '30': 6, '33': 5, '36': 4, '39': 2, '42': 1 },
      },
      {
        id: 'eleni',
        name: 'Eleni',
        place: 'Veria',
        ready: { '23': 1, '25': 2, '27': 3, '30': 3, '33': 2, '36': 2, '39': 1, '42': 1 },
      },
    ],
    skipped: [],
    vehicle: TRUCK,
    landDay: 6,
    nextDay: 12,
    spareDays: 1,
    shelfDays: 12,
    pallets: [],
    extraSales: [],
    swaps: {},
    told: { early: {}, late: {} },
    whatIf: {},
    seq: 1,
  };

  // Open mid-morning: someone already put the obvious pallets on.
  const started: [SizeId, string][] = [
    ['30', 'nikos'],
    ['30', 'nikos'],
    ['30', 'nikos'],
    ['33', 'nikos'],
    ['33', 'nikos'],
    ['27', 'eleni'],
    ['27', 'eleni'],
    ['36', 'nikos'],
  ];
  return started.reduce((current, [size, grower]) => {
    const pack = size === '36' ? 10 : 30;
    const result = put(current, worldOf(current), size, pack, grower);
    return 'plan' in result ? result.plan : current;
  }, plan);
}
