import { dayLabel } from '../engine/calendar';
import { TRUCK, packOf } from '../engine/catalog';
import { sizeOf } from '../engine/load';
import type { PackId, Plan, SizeId } from '../engine/types';

/** The numbers behind the picture, as a table. One row per size, and every cell can be typed in or pasted. */
export interface Column {
  id: string;
  group: 'have' | 'sales' | 'ready';
  title: string;
  /** Said to screen readers, together with the size. */
  says: string;
  get: (plan: Plan, size: SizeId) => number;
  set: (plan: Plan, size: SizeId, value: number) => Plan;
}

const whole = (value: number) => Math.max(0, Math.round(value));
const halves = (value: number) => Math.max(0, Math.round(value * 2) / 2);

const storeOf = (plan: Plan, size: SizeId) => {
  const lots = plan.stock[size] ?? [];
  return {
    cases: lots.reduce((sum, lot) => sum + lot.cases, 0),
    landed: Math.min(0, ...lots.map((lot) => lot.landed)),
  };
};

export function columnsOf(plan: Plan): Column[] {
  return [
    {
      id: 'store',
      group: 'have',
      title: 'In store',
      says: 'cases in store',
      get: (p, size) => storeOf(p, size).cases,
      set: (p, size, value) => ({
        ...p,
        stock: { ...p.stock, [size]: [{ cases: whole(value), landed: storeOf(p, size).landed }] },
      }),
    },
    {
      id: 'age',
      group: 'have',
      title: 'Days in store',
      says: 'days in store',
      get: (p, size) => -storeOf(p, size).landed,
      set: (p, size, value) => ({
        ...p,
        stock: { ...p.stock, [size]: [{ cases: storeOf(p, size).cases, landed: -whole(value) }] },
      }),
    },
    ...plan.arrivals.map(
      (arrival): Column => ({
        id: `arrival-${arrival.id}`,
        group: 'have',
        title: `Lands ${dayLabel(plan.today, arrival.day)}`,
        says: `cases on the truck that lands ${dayLabel(plan.today, arrival.day)}`,
        get: (p, size) => p.arrivals.find((a) => a.id === arrival.id)?.cases[size] ?? 0,
        set: (p, size, value) => ({
          ...p,
          arrivals: p.arrivals.map((a) => (a.id === arrival.id ? { ...a, cases: { ...a.cases, [size]: whole(value) } } : a)),
        }),
      }),
    ),
    ...plan.customers.map(
      (customer): Column => ({
        id: `customer-${customer.id}`,
        group: 'sales',
        title: customer.name,
        says: `cases a day for ${customer.name}`,
        get: (p, size) => p.customers.find((c) => c.id === customer.id)?.perDay[size] ?? 0,
        set: (p, size, value) => ({
          ...p,
          customers: p.customers.map((c) => (c.id === customer.id ? { ...c, perDay: { ...c.perDay, [size]: whole(value) } } : c)),
        }),
      }),
    ),
    ...plan.growers.map(
      (grower): Column => ({
        id: `grower-${grower.id}`,
        group: 'ready',
        title: grower.name,
        says: `pallets ready at ${grower.name}`,
        get: (p, size) => p.growers.find((g) => g.id === grower.id)?.ready[size] ?? 0,
        set: (p, size, value) => ({
          ...p,
          growers: p.growers.map((g) => (g.id === grower.id ? { ...g, ready: { ...g.ready, [size]: halves(value) } } : g)),
        }),
      }),
    ),
  ];
}

/** "1.200", "1,200", "1 200" and "2,5" all mean what a European trader means by them. */
export function toNumber(text: string): number | null {
  const bare = text.replace(/[\s\u00a0]/g, '');
  if (bare === '') return 0;
  if (/^\d{1,3}([.,]\d{3})+$/.test(bare)) return Number(bare.replace(/[.,]/g, ''));
  const value = Number(bare.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Fill cells from a copied block, right and down from where you paste, like a spreadsheet does. */
export function paste(plan: Plan, text: string, row: number, column: number): { plan: Plan; cells: number } {
  const columns = columnsOf(plan);
  let next = plan;
  let cells = 0;
  text
    .replace(/\r/g, '')
    .replace(/\n+$/, '')
    .split('\n')
    .forEach((line, r) =>
      line.split('\t').forEach((cell, c) => {
        const size = plan.sizes[row + r];
        const target = columns[column + c];
        const value = toNumber(cell);
        if (!size || !target || value === null) return;
        next = target.set(next, size.id, value);
        cells++;
      }),
    );
  return { plan: cells > 0 ? { ...next, sample: false } : plan, cells };
}

/** Other packing means other pallets, so the ones with this size come off the truck. */
export function repackSize(plan: Plan, size: SizeId, pack: PackId): Plan {
  if (sizeOf(plan, size).pack === pack) return plan;
  return {
    ...plan,
    sample: false,
    sizes: plan.sizes.map((s) => (s.id === size ? { ...s, pack } : s)),
    pallets: plan.pallets.filter((pallet) => pallet.parts.every((part) => part.size !== size)),
    swaps: Object.fromEntries(Object.entries(plan.swaps).filter(([from, to]) => from !== size && to.use !== size)),
  };
}

const freshId = (taken: string[], word: string): string => {
  let n = taken.length + 1;
  while (taken.includes(`${word}${n}`)) n++;
  return `${word}${n}`;
};

export const MOST_CUSTOMERS = 6;
export const MOST_GROWERS = 4;

export function addCustomer(plan: Plan): Plan {
  const id = freshId(plan.customers.map((c) => c.id), 'customer');
  return { ...plan, sample: false, customers: [...plan.customers, { id, name: `Customer ${plan.customers.length + 1}`, perDay: {} }] };
}

export function addGrower(plan: Plan): Plan {
  const id = freshId(plan.growers.map((g) => g.id), 'grower');
  return {
    ...plan,
    sample: false,
    growers: [...plan.growers, { id, name: `Grower ${plan.growers.length + 1}`, place: 'New', ready: {} }],
  };
}

export function addArrival(plan: Plan): Plan {
  const id = freshId(plan.arrivals.map((a) => a.id), 'arrival');
  return { ...plan, sample: false, arrivals: [...plan.arrivals, { id, day: Math.min(2, plan.landDay), cases: {} }] };
}

export function removeColumn(plan: Plan, id: string): Plan {
  const [kind, ...rest] = id.split('-');
  const which = rest.join('-');
  const base = { ...plan, sample: false };
  if (kind === 'customer') return { ...base, customers: plan.customers.filter((c) => c.id !== which) };
  if (kind === 'arrival') return { ...base, arrivals: plan.arrivals.filter((a) => a.id !== which) };
  return {
    ...base,
    growers: plan.growers.filter((g) => g.id !== which),
    skipped: plan.skipped.filter((g) => g !== which),
    pallets: plan.pallets.filter((pallet) => pallet.grower !== which),
  };
}

export function renameColumn(plan: Plan, id: string, name: string): Plan {
  const [kind, ...rest] = id.split('-');
  const which = rest.join('-');
  const base = { ...plan, sample: false };
  if (kind === 'customer') return { ...base, customers: plan.customers.map((c) => (c.id === which ? { ...c, name } : c)) };
  return { ...base, growers: plan.growers.map((g) => (g.id === which ? { ...g, name } : g)) };
}

/** The same sizes, customers and growers, with every number at zero. */
export function emptied(plan: Plan): Plan {
  return {
    ...plan,
    sample: false,
    stock: {},
    arrivals: [],
    customers: plan.customers.map((customer) => ({ ...customer, perDay: {} })),
    growers: plan.growers.map((grower) => ({ ...grower, ready: {} })),
    skipped: [],
    vehicle: TRUCK,
    pallets: [],
    extraSales: [],
    swaps: {},
    told: { early: {}, late: {} },
    whatIf: {},
  };
}

/** Pallets of a size on the truck. */
export const loadedOf = (plan: Plan, size: SizeId): number =>
  plan.pallets
    .flatMap((pallet) => pallet.parts)
    .filter((part) => part.size === size)
    .reduce((sum, part) => sum + part.layers / packOf(sizeOf(plan, size)).layers, 0);
