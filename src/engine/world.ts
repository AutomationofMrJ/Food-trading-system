import type { Arrival, Customer, GrowerId, Plan, SizeId, WhatIfId } from './types';

/** How many days ahead demand is worked out. Slow sizes can last long, so look far. */
export const FAR = 120;

const PROMO_DAYS = 6;
const PROMO_FACTOR = 1.6;
const QUIET_FACTOR = 0.8;
const LATE_DAYS = 2;

export interface Promo {
  customer: Customer;
  sizes: SizeId[];
  from: number;
  to: number;
}

/** The plan after all what-ifs are applied. Every calculation starts here. */
export interface World {
  /** Cases per day, per size. */
  demand: Record<SizeId, number[]>;
  arrivals: Arrival[];
  ready: Record<GrowerId, Record<SizeId, number>>;
  promo: Promo | null;
}

const total = (customer: Customer) => Object.values(customer.perDay).reduce((sum, n) => sum + n, 0);

/** The promo hits the biggest customer, on the two sizes they buy most. */
export function promoOf(plan: Plan, from: number): Promo | null {
  const customer = [...plan.customers].sort((a, b) => total(b) - total(a))[0];
  if (!customer) return null;
  const sizes = plan.sizes
    .map((size) => size.id)
    .filter((id) => (customer.perDay[id] ?? 0) > 0)
    .sort((a, b) => customer.perDay[b] - customer.perDay[a])
    .slice(0, 2);
  if (sizes.length === 0) return null;
  return { customer, sizes, from, to: from + PROMO_DAYS };
}

/** The first grower runs out of the size they have most of. */
export function cropLossOf(plan: Plan): { grower: GrowerId; name: string; size: SizeId } | null {
  const grower = plan.growers[0];
  if (!grower) return null;
  const size = plan.sizes
    .map((s) => s.id)
    .filter((id) => (grower.ready[id] ?? 0) > 0)
    .sort((a, b) => grower.ready[b] - grower.ready[a])[0];
  return size ? { grower: grower.id, name: grower.name, size } : null;
}

/** Days a truck on its way is later than planned, in the what-if. It hits the first one to land. */
export function lateBy(plan: Plan, arrivalId: string): number {
  const first = [...plan.arrivals].sort((a, b) => a.day - b.day)[0];
  return plan.whatIf.late !== undefined && first?.id === arrivalId ? LATE_DAYS : 0;
}

/** Everyday sales of one size, all customers together, in cases. */
export const salesPerDay = (plan: Plan, size: SizeId): number =>
  plan.customers.reduce((sum, customer) => sum + (customer.perDay[size] ?? 0), 0);

export function worldOf(plan: Plan): World {
  const on = (id: WhatIfId) => plan.whatIf[id] !== undefined;
  const promo = plan.whatIf.promo === undefined ? null : promoOf(plan, plan.whatIf.promo);
  const loss = on('crop') ? cropLossOf(plan) : null;

  const demand: World['demand'] = {};
  for (const { id } of plan.sizes) {
    const everyDay = salesPerDay(plan, id) * (on('quiet') ? QUIET_FACTOR : 1);
    const days = new Array<number>(FAR).fill(everyDay);
    if (promo?.sizes.includes(id)) {
      const extra = (promo.customer.perDay[id] ?? 0) * (PROMO_FACTOR - 1);
      for (let day = Math.max(0, promo.from); day < Math.min(promo.to, FAR); day++) days[day] += extra;
    }
    demand[id] = days;
  }
  for (const sale of plan.extraSales) {
    if (demand[sale.size] && sale.day >= 0 && sale.day < FAR) demand[sale.size][sale.day] += sale.cases;
  }

  const arrivals = plan.arrivals.map((arrival) => {
    const late = lateBy(plan, arrival.id);
    return late > 0 ? { ...arrival, day: arrival.day + late } : arrival;
  });

  const ready: World['ready'] = {};
  for (const grower of plan.growers) {
    ready[grower.id] = plan.skipped.includes(grower.id) ? {} : { ...grower.ready };
    if (loss?.grower === grower.id) ready[grower.id][loss.size] = 0;
  }

  return { demand, arrivals, ready, promo };
}
