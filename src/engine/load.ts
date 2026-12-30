import { PALLET_KG, casesInLayers, fullPalletKg, packOf } from './catalog';
import type { GrowerId, PackId, Pallet, Part, Plan, Size, SizeId } from './types';
import type { World } from './world';

/** Room for rounding in pallet fractions. */
const TINY = 1e-6;

export interface Load {
  /** Places on the floor. */
  spots: number;
  used: number;
  /** Places you can still fill. */
  free: number;
  /** Empty places you can no longer use, because the truck is at its weight limit. */
  locked: number;
  kg: number;
  /** Weight kept back to top up the half-empty pallets. */
  reservedKg: number;
  maxKg: number;
  /** Mixed pallets that still have room on top. */
  open: Pallet[];
  /** Nothing more fits: no floor or no weight left, and no half-empty pallets. */
  full: boolean;
}

/** Pallets a grower still has, per size, after what is on the truck. */
export type Left = Record<GrowerId, Record<SizeId, number>>;

export const sizeOf = (plan: Plan, id: SizeId): Size => {
  const size = plan.sizes.find((s) => s.id === id);
  if (!size) throw new Error(`Unknown size ${id}`);
  return size;
};

export const packIdOf = (plan: Plan, pallet: Pallet): PackId => sizeOf(plan, pallet.parts[0].size).pack;

export const layersOf = (pallet: Pallet): number => pallet.parts.reduce((sum, part) => sum + part.layers, 0);

export const freeLayersOf = (plan: Plan, pallet: Pallet): number =>
  packOf(sizeOf(plan, pallet.parts[0].size)).layers - layersOf(pallet);

export const casesOf = (plan: Plan, pallet: Pallet): number =>
  pallet.parts.reduce((sum, part) => sum + casesInLayers(sizeOf(plan, part.size), part.layers), 0);

export const kgOf = (plan: Plan, pallet: Pallet): number =>
  pallet.parts.reduce((sum, part) => {
    const size = sizeOf(plan, part.size);
    return sum + casesInLayers(size, part.layers) * packOf(size).kgGross;
  }, PALLET_KG);

export function loadOf(plan: Plan): Load {
  const spots = plan.vehicle.rows * 2;
  const used = plan.pallets.length;
  const kg = plan.pallets.reduce((sum, pallet) => sum + kgOf(plan, pallet), 0);
  const open = plan.pallets.filter((pallet) => freeLayersOf(plan, pallet) > 0);

  const reservedKg = open.reduce((sum, pallet) => {
    const pack = packOf(sizeOf(plan, pallet.parts[0].size));
    return sum + freeLayersOf(plan, pallet) * pack.casesPerLayer * pack.kgGross;
  }, 0);
  const lightest = Math.min(...plan.sizes.map(fullPalletKg));
  const byWeight = Math.max(0, Math.floor((plan.vehicle.maxKg - kg - reservedKg) / lightest + TINY));
  const empty = Math.max(0, spots - used);
  const free = Math.min(empty, byWeight);
  return {
    spots,
    used,
    free,
    locked: empty - free,
    kg,
    reservedKg,
    maxKg: plan.vehicle.maxKg,
    open,
    full: used > 0 && free === 0 && open.length === 0,
  };
}

export function leftOf(plan: Plan, world: World): Left {
  const left: Left = {};
  for (const grower of plan.growers) left[grower.id] = { ...world.ready[grower.id] };
  for (const pallet of plan.pallets) {
    const yard = left[pallet.grower];
    if (!yard) continue;
    for (const part of pallet.parts) {
      yard[part.size] = (yard[part.size] ?? 0) - part.layers / packOf(sizeOf(plan, part.size)).layers;
    }
  }
  return left;
}

export interface Overbooked {
  grower: GrowerId;
  size: SizeId;
  /** Pallets on the truck that the grower cannot deliver. Last loaded comes off first. */
  palletIds: string[];
}

/** Pallets on the truck that a grower does not have after all. */
export function overbookedOf(plan: Plan, left: Left): Overbooked[] {
  return plan.growers.flatMap((grower) =>
    plan.sizes.flatMap(({ id }) => {
      let over = -(left[grower.id]?.[id] ?? 0);
      const palletIds: string[] = [];
      for (const pallet of [...plan.pallets].reverse()) {
        const part = pallet.parts.find((p) => p.size === id);
        if (over <= TINY || pallet.grower !== grower.id || !part) continue;
        palletIds.push(pallet.id);
        over -= part.layers / packOf(sizeOf(plan, id)).layers;
      }
      return palletIds.length > 0 ? [{ grower: grower.id, size: id, palletIds }] : [];
    }),
  );
}

export type Refusal = 'none-left' | 'no-spot' | 'too-heavy';
export type LoadResult = { plan: Plan; palletId: string } | { refused: Refusal };

/** Growers that still have this much, the one with most left first. */
export function growersWith(plan: Plan, left: Left, size: SizeId, pallets: number): GrowerId[] {
  return plan.growers
    .map((grower) => grower.id)
    .filter((id) => (left[id]?.[size] ?? 0) >= pallets - TINY)
    .sort((a, b) => left[b][size] - left[a][size]);
}

/** A half-empty pallet this many layers of a size can go on. */
export function openPalletFor(plan: Plan, left: Left, size: Size, layers: number, grower?: GrowerId): Pallet | undefined {
  const pack = packOf(size);
  return plan.pallets.find(
    (pallet) =>
      (!grower || pallet.grower === grower) &&
      freeLayersOf(plan, pallet) >= layers &&
      packIdOf(plan, pallet) === size.pack &&
      (left[pallet.grower]?.[size.id] ?? 0) >= layers / pack.layers - TINY,
  );
}

/** Put layers of one size on the truck: on a half-empty pallet if one fits, otherwise on a new pallet. */
export function put(plan: Plan, world: World, id: SizeId, layers: number, grower?: GrowerId): LoadResult {
  const size = sizeOf(plan, id);
  const pack = packOf(size);
  const left = leftOf(plan, world);

  const open = openPalletFor(plan, left, size, layers, grower);
  if (open) return { plan: withPart(plan, open.id, id, layers), palletId: open.id };

  const from = growersWith(plan, left, id, layers / pack.layers).filter((g) => !grower || g === grower)[0];
  if (!from) return { refused: 'none-left' };

  const load = loadOf(plan);
  if (load.used >= load.spots) return { refused: 'no-spot' };
  if (load.kg + load.reservedKg + fullPalletKg(size) > load.maxKg) return { refused: 'too-heavy' };

  const pallet: Pallet = { id: `p${plan.seq}`, grower: from, parts: [{ size: id, layers }] };
  return { plan: { ...plan, seq: plan.seq + 1, pallets: [...plan.pallets, pallet] }, palletId: pallet.id };
}

function withPart(plan: Plan, palletId: string, size: SizeId, layers: number): Plan {
  return {
    ...plan,
    pallets: plan.pallets.map((pallet) => {
      if (pallet.id !== palletId) return pallet;
      const same = pallet.parts.find((part) => part.size === size);
      const parts: Part[] = same
        ? pallet.parts.map((part) => (part === same ? { ...part, layers: part.layers + layers } : part))
        : [...pallet.parts, { size, layers }];
      return { ...pallet, parts };
    }),
  };
}

export const takeOff = (plan: Plan, ...palletIds: string[]): Plan => ({
  ...plan,
  pallets: plan.pallets.filter((pallet) => !palletIds.includes(pallet.id)),
});

/** Rebuild one pallet. Parts without layers fall off, and an empty pallet leaves the truck. */
export function rebuild(plan: Plan, palletId: string, parts: Part[]): Plan {
  const kept = parts.filter((part) => part.layers > 0);
  if (kept.length === 0) return takeOff(plan, palletId);
  return {
    ...plan,
    pallets: plan.pallets.map((pallet) => (pallet.id === palletId ? { ...pallet, parts: kept } : pallet)),
  };
}
