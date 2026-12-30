import { dayLabel } from './calendar';
import { casesInLayers, casesPerPallet, packOf } from './catalog';
import { count } from './coach';
import { casesOf, sizeOf } from './load';
import type { Grower, Pallet, Plan, SizeId } from './types';

export interface GrowerOrder {
  grower: Grower;
  pallets: Pallet[];
  /** Full pallets of one size. */
  full: { size: SizeId; pallets: number; cases: number; pack: string }[];
  /** Pallets with more than one size, or not filled to the top. */
  mixed: { palletId: string; parts: { size: SizeId; layers: number; cases: number }[]; pack: string }[];
  cases: number;
  kgNet: number;
}

export function ordersOf(plan: Plan): GrowerOrder[] {
  return plan.growers
    .map((grower) => {
      const pallets = plan.pallets.filter((pallet) => pallet.grower === grower.id);
      const isFull = (pallet: Pallet) =>
        pallet.parts.length === 1 && pallet.parts[0].layers === packOf(sizeOf(plan, pallet.parts[0].size)).layers;
      const full = plan.sizes.flatMap((size) => {
        const n = pallets.filter((pallet) => isFull(pallet) && pallet.parts[0].size === size.id).length;
        return n ? [{ size: size.id, pallets: n, cases: n * casesPerPallet(size), pack: packOf(size).name }] : [];
      });
      const mixed = pallets
        .filter((pallet) => !isFull(pallet))
        .map((pallet) => ({
          palletId: pallet.id,
          pack: packOf(sizeOf(plan, pallet.parts[0].size)).name,
          parts: pallet.parts.map((part) => ({
            size: part.size,
            layers: part.layers,
            cases: casesInLayers(sizeOf(plan, part.size), part.layers),
          })),
        }));
      return {
        grower,
        pallets,
        full,
        mixed,
        cases: pallets.reduce((sum, pallet) => sum + casesOf(plan, pallet), 0),
        kgNet: pallets.reduce(
          (sum, pallet) =>
            sum +
            pallet.parts.reduce((kg, part) => {
              const size = sizeOf(plan, part.size);
              return kg + casesInLayers(size, part.layers) * packOf(size).kgNet;
            }, 0),
          0,
        ),
      };
    })
    .filter((order) => order.pallets.length > 0);
}

/** A message you can paste in an email or chat. */
export function orderText(plan: Plan, order: GrowerOrder): string {
  const lines = [
    `Hi ${order.grower.name},`,
    '',
    `Please load for us, to land on ${dayLabel(plan.today, plan.landDay)}:`,
    ...order.full.map((line) => `- Size ${line.size}: ${count(line.pallets, 'pallet')} (${line.cases} x ${line.pack})`),
    ...order.mixed.map((line) => {
      const parts = line.parts.map((part) => `${part.layers} layers of ${part.size}`).join(' + ');
      const cases = line.parts.reduce((sum, part) => sum + part.cases, 0);
      return `- ${line.parts.length > 1 ? 'Mixed pallet' : 'Part of a pallet'}: ${parts} (${cases} x ${line.pack})`;
    }),
    '',
    `Total: ${count(order.pallets.length, 'pallet')}, ${order.cases} cases, ${(order.kgNet / 1000).toFixed(1)} t of fruit.`,
    '',
    'Can you confirm today? Thank you!',
  ];
  return lines.join('\n');
}
