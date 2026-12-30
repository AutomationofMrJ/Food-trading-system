import type { CSSProperties } from 'react';
import { useId } from 'react';
import { SIZES, casesInLayers, gramsOf, packOf } from '../engine/catalog';
import type { PackId, Part, Size, SizeId } from '../engine/types';

/** Every size keeps its own green, everywhere: dark for big kiwis, light for small ones. */
export const shadeOf = (size: SizeId): string => `var(--size-${Math.max(0, SIZES.findIndex((s) => s.id === size)) + 1})`;

const RAYS = Array.from({ length: 30 }, (_, i) => (i * 360) / 30);
const SEEDS = Array.from({ length: 24 }, (_, i) => ({ turn: (i * 360) / 24 + 7, r: i % 2 ? 20 : 24.5 }));

function Flesh() {
  return (
    <>
      <circle cx="50" cy="50" r="44" className="kiwi-flesh" />
      <circle cx="50" cy="50" r="34" className="kiwi-heart" />
      {RAYS.map((turn) => (
        <path key={turn} d="M50 37V8" transform={`rotate(${turn} 50 50)`} className="kiwi-ray" />
      ))}
      {SEEDS.map(({ turn, r }) => (
        <ellipse key={turn} cx="50" cy={50 - r} rx="1.7" ry="3.4" transform={`rotate(${turn} 50 50)`} className="kiwi-seed" />
      ))}
    </>
  );
}

/** Drawn once on the page, so rows and buttons can reuse it. */
export function KiwiSymbol() {
  return (
    <svg width="0" height="0" className="offstage" aria-hidden="true">
      <symbol id="kiwi" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="49" className="kiwi-skin" />
        <Flesh />
        <ellipse cx="50" cy="50" rx="11" ry="10" className="kiwi-core" />
      </symbol>
    </svg>
  );
}

/** A kiwi drawn to size: twice the weight is twice the surface. */
export function Kiwi({ size, scale = 36 }: { size: Size; scale?: number }) {
  const across = Math.sqrt(gramsOf(size) / 130) * scale;
  return (
    <span className="kiwi" style={{ width: scale, height: scale }}>
      <svg width={across} height={across} aria-hidden="true">
        <use href="#kiwi" />
      </svg>
    </span>
  );
}

/** A slice that fills up like a dial. */
export function KiwiDial({ part, done }: { part: number; done: boolean }) {
  const mask = useId();
  const around = 2 * Math.PI * 23;
  return (
    <svg viewBox="0 0 100 100" className={`dial${done ? ' is-done' : ''}`} aria-hidden="true">
      <circle cx="50" cy="50" r="49" className="kiwi-skin" />
      <circle cx="50" cy="50" r="44" className="kiwi-unripe" />
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
        <circle
          cx="50"
          cy="50"
          r="23"
          fill="none"
          stroke="#fff"
          strokeWidth="46"
          strokeDasharray={`${Math.min(1, Math.max(0, part)) * around} ${around}`}
          transform="rotate(-90 50 50)"
          className="dial-sweep"
        />
      </mask>
      <g mask={`url(#${mask})`}>
        <Flesh />
      </g>
      <ellipse cx="50" cy="50" rx="15" ry="14" className="kiwi-core" />
      {done && <path d="M43.5 50.5l4.6 4.6 8.6-9.6" className="dial-check" />}
    </svg>
  );
}

/** The little oval fruit sticker. It carries the size number wherever fruit shows up. */
export function Sticker({ size, className = '' }: { size: SizeId; className?: string }) {
  return <span className={`sticker ${className}`}>{size}</span>;
}

/** A pallet seen from above. Two sizes on it show as two halves. */
export function PalletTop({ parts, pack, plain = false }: { parts: Part[]; pack: PackId; plain?: boolean }) {
  return (
    <span className={`pallet-top${pack === 'box' ? ' of-boxes' : ''}`} aria-hidden="true">
      {parts.map((part) => (
        <span key={part.size} className="pallet-part" style={{ '--shade': shadeOf(part.size), flexGrow: part.layers } as CSSProperties}>
          {!plain && <Sticker size={part.size} />}
        </span>
      ))}
    </span>
  );
}

/** "30 layers, 240 trays" */
export function layersText(size: Size, layers: number): string {
  const cases = casesInLayers(size, layers);
  const unit = packOf(size).id === 'box' ? 'boxes' : 'trays';
  return `${layers} ${layers === 1 ? 'layer' : 'layers'}, ${cases} ${unit}`;
}
