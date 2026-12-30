import { sellingDaysBetween } from './calendar';
import { casesInLayers } from './catalog';
import { derive } from './derive';
import { Flow } from './flow';
import { sizeOf } from './load';
import type { Arrival, Lot, Plan, SizeId } from './types';

/** The truck is ordered: it joins the trucks on the way, and planning moves to the next one. */
export function order(plan: Plan): Plan {
  const cases: Record<SizeId, number> = {};
  for (const pallet of plan.pallets) {
    for (const part of pallet.parts) {
      cases[part.size] = (cases[part.size] ?? 0) + casesInLayers(sizeOf(plan, part.size), part.layers);
    }
  }
  const arrival: Arrival = { id: `truck${plan.seq}`, day: plan.landDay, cases };
  const rhythm = Math.max(1, plan.nextDay - plan.landDay);
  // Shortages customers know about now all lie before the new landing day.
  const early = { ...plan.told.early };
  for (const [size, known] of Object.entries(plan.told.late)) early[size] = (early[size] ?? 0) + known;
  return {
    ...plan,
    seq: plan.seq + 1,
    arrivals: plan.pallets.length > 0 ? [...plan.arrivals, arrival] : plan.arrivals,
    pallets: [],
    told: { early, late: {} },
    landDay: plan.nextDay,
    nextDay: plan.nextDay + rhythm,
  };
}

/** Move to a later date: sell what was expected to sell, and land the trucks that were due. */
export function moveTo(start: Plan, today: string): Plan {
  const days = sellingDaysBetween(start.today, today);
  if (days === 0) return start.today === today ? start : { ...start, today };

  // A truck that should have landed by now was sent.
  let plan = start;
  while (plan.landDay < days + 1) plan = order(plan);

  const view = derive(plan);
  const stock: Record<SizeId, Lot[]> = {};
  for (const lane of view.lanes) {
    const lots = new Map<number, number>();
    for (const block of lane.blocks) {
      if (block.kind === 'swap' || block.kind === 'load') continue;
      if (block.kind === 'coming' && block.landed >= days) continue;
      const sold = block.start < days ? new Flow(lane.demand).between(block.start, Math.min(block.end, days)) : 0;
      const cases = Math.round(block.cases - sold);
      if (cases > 0) lots.set(block.landed - days, (lots.get(block.landed - days) ?? 0) + cases);
    }
    stock[lane.size.id] = [...lots].map(([landed, cases]) => ({ landed, cases }));
  }

  return {
    ...plan,
    today,
    stock,
    arrivals: view.world.arrivals
      .filter((arrival) => arrival.day >= days)
      .map((arrival) => ({ ...arrival, day: arrival.day - days })),
    landDay: plan.landDay - days,
    nextDay: plan.nextDay - days,
    extraSales: plan.extraSales.filter((sale) => sale.day >= days).map((sale) => ({ ...sale, day: sale.day - days })),
    whatIf: plan.whatIf.promo === undefined ? {} : { promo: plan.whatIf.promo - days },
  };
}
