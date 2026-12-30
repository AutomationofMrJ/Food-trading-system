import type { Pack, PackId, Size, Vehicle } from './types';

/**
 * Trade facts used as defaults.
 *
 * Sizes: European kiwi calibres, the number of fruits in 3 kg.
 * Packs: 50 x 30 cm single-layer trays of 3 kg go 240 to a block pallet, 40 x 30 cm boxes of 10 kg go 100.
 * Truck: a 13.6 m reefer takes 26 block pallets and carries about 22 t.
 * Container: a 40 ft high cube reefer takes 20 block pallets and carries about 27.7 t.
 */
export const PACKS: Record<PackId, Pack> = {
  tray: { id: 'tray', name: '3 kg tray', kgNet: 3, kgGross: 3.3, casesPerLayer: 8, layers: 30, layerStep: 5 },
  box: { id: 'box', name: '10 kg box', kgNet: 10, kgGross: 10.6, casesPerLayer: 10, layers: 10, layerStep: 1 },
};

/** The empty wooden pallet. */
export const PALLET_KG = 25;

export const SIZES: Size[] = [
  { id: '23', gramsFrom: 125, gramsTo: 135, pack: 'tray' },
  { id: '25', gramsFrom: 115, gramsTo: 125, pack: 'tray' },
  { id: '27', gramsFrom: 105, gramsTo: 115, pack: 'tray' },
  { id: '30', gramsFrom: 95, gramsTo: 105, pack: 'tray' },
  { id: '33', gramsFrom: 85, gramsTo: 95, pack: 'tray' },
  { id: '36', gramsFrom: 80, gramsTo: 85, pack: 'box' },
  { id: '39', gramsFrom: 75, gramsTo: 80, pack: 'box' },
  { id: '42', gramsFrom: 70, gramsTo: 75, pack: 'box' },
];

export const TRUCK: Vehicle = { id: 'truck', kind: 'truck', name: 'Truck', rows: 13, maxKg: 22000 };
export const CONTAINER: Vehicle = { id: 'container', kind: 'container', name: 'Container', rows: 10, maxKg: 27700 };

export const packOf = (size: Size): Pack => PACKS[size.pack];
export const casesPerPallet = (size: Size): number => packOf(size).casesPerLayer * packOf(size).layers;
export const casesInLayers = (size: Size, layers: number): number => packOf(size).casesPerLayer * layers;

/** Weight of a full pallet on the scale. */
export const fullPalletKg = (size: Size): number => casesPerPallet(size) * packOf(size).kgGross + PALLET_KG;

export const gramsOf = (size: Size): number => (size.gramsFrom + size.gramsTo) / 2;
