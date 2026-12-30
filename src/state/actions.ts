import { dayLabel, lastDayOf } from '../engine/calendar';
import { CONTAINER, TRUCK, packOf } from '../engine/catalog';
import { type Step, count } from '../engine/coach';
import { derive, laneOf } from '../engine/derive';
import { type Refusal, layersOf, rebuild, sizeOf, takeOff } from '../engine/load';
import { fillGaps, finishPallet, loadNext, pullTo, skipGrower, swap, tell, topUp, unloadLast } from '../engine/planner';
import type { GrowerId, Part, Plan, SizeId, WhatIfId } from '../engine/types';
import { cropLossOf, lateBy, promoOf } from '../engine/world';

/** Everything a person can do on the board. Each action gives a new plan and says what happened. */
export type Outcome = { plan: Plan; text: string } | { refused: string };

const growerName = (plan: Plan, id: GrowerId) => plan.growers.find((grower) => grower.id === id)?.name ?? 'the grower';

export const unitsOf = (plan: Plan, size: SizeId, n: number): string =>
  packOf(sizeOf(plan, size)).id === 'box' ? count(n, 'box', 'boxes') : count(n, 'tray');

/** "30s last until Thu 14 Jan" */
export function lasts(plan: Plan, size: SizeId, view = derive(plan)): string {
  const { reach } = laneOf(view, size);
  if (reach <= 0) return `There are no ${size}s to sell`;
  return Number.isFinite(reach) ? `${size}s last until ${dayLabel(plan.today, lastDayOf(reach))}` : `Nobody buys ${size}s`;
}

export function whyNot(plan: Plan, reason: Refusal, size: SizeId, grower?: GrowerId): string {
  switch (reason) {
    case 'none-left':
      return grower ? `${growerName(plan, grower)} has no more ${size}s.` : `No grower has more ${size}s.`;
    case 'no-spot':
      return `The ${plan.vehicle.kind} is full. Take a pallet off first.`;
    case 'too-heavy':
      return `The ${plan.vehicle.kind} is at its weight limit. Take a pallet off first.`;
  }
}

export function loadOne(plan: Plan, size: SizeId, grower?: GrowerId): Outcome {
  const result = loadNext(plan, size, grower);
  if ('refused' in result) return { refused: whyNot(plan, result.refused, size, grower) };
  const pallet = result.plan.pallets.find((p) => p.id === result.palletId)!;
  const others = pallet.parts.filter((part) => part.size !== size);
  const full = layersOf(pallet) === packOf(sizeOf(plan, size)).layers;
  const what =
    others.length > 0
      ? `${size}s share a pallet with ${others.map((part) => `${part.size}s`).join(' and ')}`
      : `${full ? 'A pallet' : 'Part of a pallet'} of ${size} from ${growerName(plan, pallet.grower)} is on`;
  return { plan: result.plan, text: `${what}. ${lasts(result.plan, size)}.` };
}

export function unloadOne(plan: Plan, size: SizeId): Outcome {
  const next = unloadLast(plan, size);
  if (next === plan) return { refused: `There are no ${size}s on the ${plan.vehicle.kind} to take off.` };
  return { plan: next, text: `One ${size} is off. ${lasts(next, size)}.` };
}

/** Drag the end of a row. `start` is the plan when the drag began. */
export function pullRow(start: Plan, size: SizeId, day: number): { plan: Plan; text: string; refused?: string } {
  const { plan, refused } = pullTo(start, size, day);
  return { plan, text: `${lasts(plan, size)}.`, refused: refused && whyNot(plan, refused, size) };
}

export function follow(plan: Plan, step: Exclude<Step, { do: 'order' | 'numbers' }>): Outcome {
  const added = (next: Plan) => next.pallets.length - plan.pallets.length;
  switch (step.do) {
    case 'fill': {
      const next = fillGaps(plan);
      return { plan: next, text: `${count(added(next), 'pallet')} loaded to close the gaps.` };
    }
    case 'topUp': {
      const next = topUp(plan);
      return { plan: next, text: `${count(added(next), 'pallet')} added to fill the ${plan.vehicle.kind}.` };
    }
    case 'finish': {
      const next = finishPallet(plan, step.palletId);
      const parts = next.pallets.find((pallet) => pallet.id === step.palletId)?.parts ?? [];
      return { plan: next, text: `The pallet is full now: ${parts.map((part) => `${part.size}s`).join(' and ')}.` };
    }
    case 'swap':
      return replace(plan, step.size, step.use, step.until);
    case 'trade': {
      const off = plan.pallets.find((pallet) => pallet.id === step.palletId)?.parts[0].size;
      const result = loadNext(takeOff(plan, step.palletId), step.size);
      if ('refused' in result) return { refused: whyNot(plan, result.refused, step.size) };
      return { plan: result.plan, text: `A ${off} made room for a ${step.size}. ${lasts(result.plan, step.size)}.` };
    }
    case 'extraSale':
      return sellExtra(plan, step.size, step.day, step.cases);
    case 'takeOff':
      return unload(plan, step.palletIds);
    case 'tell':
      return { plan: tell(plan, step.when, step.sizes), text: 'Noted. You hear it again only if it gets worse.' };
  }
}

export function unload(plan: Plan, palletIds: string[]): Outcome {
  const off = plan.pallets.filter((pallet) => palletIds.includes(pallet.id));
  const next = takeOff(plan, ...palletIds);
  const text =
    off.length === 1
      ? `The pallet of ${off[0].parts.map((part) => part.size).join(' and ')} is off the ${plan.vehicle.kind}.`
      : `${count(off.length, 'pallet')} off the ${plan.vehicle.kind}.`;
  return { plan: next, text };
}

export function repack(plan: Plan, palletId: string, parts: Part[]): Outcome {
  const next = rebuild(plan, palletId, parts);
  const kept = parts.filter((part) => part.layers > 0);
  return { plan: next, text: `${kept.map((part) => lasts(next, part.size)).join('. ')}.` };
}

/** Let another size fill in when this one runs out, or stop doing so. */
export function replace(plan: Plan, size: SizeId, use: SizeId | null, until: 'landing' | 'next' = 'landing'): Outcome {
  const next = swap(plan, size, use, until);
  const when = until === 'landing' ? `your ${plan.vehicle.kind} lands` : 'the next truck lands';
  return { plan: next, text: use ? `When ${size} runs out you sell ${use} until ${when}.` : `Nothing fills in for ${size} any more.` };
}

export function sellExtra(plan: Plan, size: SizeId, day: number, cases: number): Outcome {
  return {
    plan: { ...plan, extraSales: [...plan.extraSales, { size, day, cases }] },
    text: `Extra sale planned: ${unitsOf(plan, size, cases)} of ${size} on ${dayLabel(plan.today, day)}.`,
  };
}

export function dropExtra(plan: Plan, index: number): Outcome {
  const sale = plan.extraSales[index];
  return {
    plan: { ...plan, extraSales: plan.extraSales.filter((_, i) => i !== index) },
    text: `Extra sale of ${sale.size} removed.`,
  };
}

export function setSales(plan: Plan, customerId: string, size: SizeId, perDay: number): Outcome {
  const customers = plan.customers.map((customer) =>
    customer.id === customerId ? { ...customer, perDay: { ...customer.perDay, [size]: perDay } } : customer,
  );
  const next = { ...plan, customers };
  return { plan: next, text: `${lasts(next, size)}.` };
}

export type TruckId = 'land' | 'next' | { arrival: string };

/** Which days a truck can still move to. */
export function daysFor(plan: Plan, which: TruckId): [from: number, to: number] {
  if (which === 'land') return [1, plan.nextDay - 1];
  if (which === 'next') return [plan.landDay + 1, plan.landDay + 24];
  const late = lateBy(plan, which.arrival);
  return [late, plan.landDay + late];
}

export function moveTruck(plan: Plan, which: TruckId, day: number): Outcome {
  const [from, to] = daysFor(plan, which);
  const at = Math.min(to, Math.max(from, Math.round(day)));
  const when = dayLabel(plan.today, at);
  if (which === 'land') {
    return { plan: at === plan.landDay ? plan : { ...plan, landDay: at }, text: `Your ${plan.vehicle.kind} lands on ${when}.` };
  }
  if (which === 'next') {
    return { plan: at === plan.nextDay ? plan : { ...plan, nextDay: at }, text: `The next truck lands on ${when}.` };
  }
  const planned = at - lateBy(plan, which.arrival);
  const arrivals = plan.arrivals.map((arrival) => (arrival.id === which.arrival ? { ...arrival, day: planned } : arrival));
  const same = plan.arrivals.every((arrival) => arrival.id !== which.arrival || arrival.day === planned);
  return { plan: same ? plan : { ...plan, arrivals }, text: `The truck on its way lands on ${when}.` };
}

export interface WhatIf {
  id: WhatIfId;
  label: string;
  on: boolean;
}

export function whatIfsOf(plan: Plan): WhatIf[] {
  const promo = promoOf(plan, plan.landDay);
  const loss = cropLossOf(plan);
  const all: (WhatIf | null)[] = [
    promo && { id: 'promo', label: `${promo.customer.name} promo on ${promo.sizes.join(' and ')}`, on: false },
    plan.arrivals.length > 0 ? { id: 'late', label: 'Truck on its way is 2 days late', on: false } : null,
    { id: 'quiet', label: 'Quiet weeks, 20% less', on: false },
    loss && { id: 'crop', label: `${loss.name} has no ${loss.size}s`, on: false },
  ];
  return all.flatMap((item) => (item ? [{ ...item, on: plan.whatIf[item.id] !== undefined }] : []));
}

export function toggleWhatIf(plan: Plan, id: WhatIfId): Outcome {
  const label = whatIfsOf(plan).find((item) => item.id === id)?.label ?? '';
  const { [id]: was, ...rest } = plan.whatIf;
  const on = was === undefined;
  return {
    plan: { ...plan, whatIf: on ? { ...rest, [id]: id === 'promo' ? plan.landDay : 0 } : rest },
    text: on ? `What if: ${label}. The arrows show what changes.` : `Back to normal: ${label} is off.`,
  };
}

export function toggleGrower(plan: Plan, grower: GrowerId): Outcome {
  const skip = !plan.skipped.includes(grower);
  const name = growerName(plan, grower);
  return {
    plan: skipGrower(plan, grower, skip),
    text: skip ? `${name} is left out. Their pallets are off the ${plan.vehicle.kind}.` : `${name} is back in.`,
  };
}

export function chooseVehicle(plan: Plan, kind: 'truck' | 'container'): Outcome {
  const vehicle = kind === 'truck' ? TRUCK : CONTAINER;
  const spots = vehicle.rows * 2;
  const pallets = plan.pallets.slice(0, spots);
  const off = plan.pallets.length - pallets.length;
  return {
    plan: { ...plan, vehicle, pallets },
    text:
      `${vehicle.name}: ${spots} pallets, up to ${vehicle.maxKg / 1000} t.` +
      (off > 0 ? ` ${count(off, 'pallet')} did not fit and came off.` : ''),
  };
}
