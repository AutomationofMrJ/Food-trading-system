/**
 * Everything in the planner is measured in cases, pallets and selling days.
 *
 * A selling day is a day you deliver (Sundays are skipped). Day 0 is today.
 * A moment in time is a number: 4.5 means halfway through the fifth selling day.
 */

export type SizeId = string;
export type GrowerId = string;
export type PackId = 'tray' | 'box';

/** How fruit is packed. One case is one tray or one box. */
export interface Pack {
  id: PackId;
  name: string;
  /** Kilos of fruit in one case. */
  kgNet: number;
  /** Kilos of one case on the scale, packaging included. */
  kgGross: number;
  casesPerLayer: number;
  layers: number;
  /** Mixed pallets are cut in steps of this many layers, so the packhouse can still build them. */
  layerStep: number;
}

/** A kiwi size. The number is how many kiwis weigh 3 kg, so a low number is a big kiwi. */
export interface Size {
  id: SizeId;
  gramsFrom: number;
  gramsTo: number;
  pack: PackId;
}

/** Fruit in the cold store. `landed` is the selling day it came in, so -3 is three selling days ago. */
export interface Lot {
  cases: number;
  landed: number;
}

/** A truck that is already ordered. */
export interface Arrival {
  id: string;
  day: number;
  cases: Record<SizeId, number>;
}

export interface Customer {
  id: string;
  name: string;
  /** Expected sales in cases per selling day. */
  perDay: Record<SizeId, number>;
}

export interface Grower {
  id: GrowerId;
  name: string;
  place: string;
  /** Pallets packed and ready to load. */
  ready: Record<SizeId, number>;
}

/** Two pallets wide, `rows` deep. Block pallets of 100 x 120 cm. */
export interface Vehicle {
  id: string;
  kind: 'truck' | 'container';
  name: string;
  rows: number;
  maxKg: number;
}

export interface Part {
  size: SizeId;
  layers: number;
}

/** One pallet on the truck you are building. More than one part makes it a mixed pallet. */
export interface Pallet {
  id: string;
  grower: GrowerId;
  parts: Part[];
}

/** A one-off sale on top of the daily sales. */
export interface ExtraSale {
  size: SizeId;
  day: number;
  cases: number;
}

/** Sell another size for a while. */
export interface Swap {
  use: SizeId;
  /** Only until this truck lands, or all the way to the next truck when no grower has the size left. */
  until: 'landing' | 'next';
}

export type WhatIfId = 'promo' | 'quiet' | 'late' | 'crop';

export interface Plan {
  /** yyyy-mm-dd, the date of day 0. */
  today: string;
  /** True until someone puts in their own numbers. */
  sample: boolean;
  sizes: Size[];
  stock: Record<SizeId, Lot[]>;
  arrivals: Arrival[];
  customers: Customer[];
  growers: Grower[];
  /** Growers you leave out this time. One pick-up less, but also less to choose from. */
  skipped: GrowerId[];
  vehicle: Vehicle;
  /** Day the truck you are building lands. */
  landDay: number;
  /** Day the truck after that one lands. */
  nextDay: number;
  /** Spare days on top, in case the next truck is late. */
  spareDays: number;
  /** Selling days between landing and too old. */
  shelfDays: number;
  pallets: Pallet[];
  extraSales: ExtraSale[];
  /** What customers of a size get when that size runs out. */
  swaps: Record<SizeId, Swap>;
  /** Shortages customers already know about, in cases: before this truck lands, and after. */
  told: { early: Record<SizeId, number>; late: Record<SizeId, number> };
  /** What-ifs that are on, with the day they start. */
  whatIf: Partial<Record<WhatIfId, number>>;
  /** Counter for pallet ids. */
  seq: number;
}
