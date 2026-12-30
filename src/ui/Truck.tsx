import { type CSSProperties, useLayoutEffect, useRef } from 'react';
import { dayLabel } from '../engine/calendar';
import { count } from '../engine/coach';
import type { View } from '../engine/derive';
import { freeLayersOf, layersOf, packIdOf } from '../engine/load';
import type { Pallet, Plan, SizeId } from '../engine/types';
import { PalletTop } from './kiwi';
import { calmMotion } from './tools';

interface Props {
  plan: Plan;
  view: View;
  hot: SizeId | null;
  /** The pallet that is open in the panel. */
  open: string | null;
  onHot: (size: SizeId | null) => void;
  onOpenPallet: (id: string) => void;
  onVehicle: ((kind: 'truck' | 'container') => void) | null;
}

/** Pallets of one grower stand together, big kiwis first. */
function inOrder(plan: Plan): Pallet[] {
  const grower = (pallet: Pallet) => plan.growers.findIndex((g) => g.id === pallet.grower);
  const size = (pallet: Pallet) => plan.sizes.findIndex((s) => s.id === pallet.parts[0].size);
  return plan.pallets
    .map((pallet, i) => ({ pallet, i }))
    .sort((a, b) => grower(a.pallet) - grower(b.pallet) || size(a.pallet) - size(b.pallet) || a.i - b.i)
    .map(({ pallet }) => pallet);
}

const tons = (kg: number): string => (kg / 1000).toFixed(1);

/** The truck from above. You pay for all of it, so every empty spot shows. */
export function Truck({ plan, view, hot, open, onHot, onOpenPallet, onVehicle }: Props) {
  const { load } = view;
  const { rows, kind } = plan.vehicle;
  const pallets = inOrder(plan);
  const box = useFlight(plan);
  const spot = (i: number): CSSProperties => ({ left: `${(i % 2) * 50}%`, top: `${(Math.floor(i / 2) / rows) * 100}%` });

  return (
    <section
      className={`zone road is-${kind}`}
      aria-label={`This ${kind}`}
      style={{ '--rows': rows } as CSSProperties}
    >
      <div className="road-top">
        <span className="cab" aria-hidden="true">
          <i />
        </span>
      </div>
      <div className="road-body">
        <div className="trailer" ref={box}>
          {Array.from({ length: load.spots }, (_, i) => (
            <span
              key={i}
              className={`spot${i >= load.spots - load.locked ? ' is-locked' : ''}`}
              style={spot(i)}
              aria-hidden="true"
            />
          ))}
          {pallets.map((pallet, i) => {
            const sizes = pallet.parts.map((part) => part.size);
            const room = freeLayersOf(plan, pallet);
            const grower = plan.growers.find((g) => g.id === pallet.grower)?.name;
            const dim = open === null ? hot !== null && !sizes.includes(hot) : open !== pallet.id;
            return (
              <button
                key={pallet.id}
                type="button"
                data-pallet={pallet.id}
                className={`pallet${room > 0 ? ' has-room' : ''}${dim ? ' is-dim' : ''}`}
                style={{ ...spot(i), '--filled': layersOf(pallet) / (layersOf(pallet) + room) } as CSSProperties}
                aria-label={`Pallet of ${sizes.join(' and ')} from ${grower}${room > 0 ? ', with room on top' : ''}. Open.`}
                onClick={() => onOpenPallet(pallet.id)}
                onPointerEnter={() => onHot(sizes[0])}
                onPointerLeave={() => onHot(null)}
              >
                <PalletTop parts={pallet.parts} pack={packIdOf(plan, pallet)} />
              </button>
            );
          })}
        </div>
        <div className="scale" aria-hidden="true">
          <span className="scale-fill" style={{ height: `${Math.min(1, load.kg / load.maxKg) * 100}%` }} />
        </div>
      </div>
      <div className="zone-foot road-foot">
        <p className="road-count">
          <b>
            {load.used} of {load.spots}
          </b>{' '}
          spots
          <br />
          <b>{tons(load.kg)}</b> of {tons(load.maxKg)} t
        </p>
        {load.locked > 0 && <p className="road-note">{count(load.locked, 'spot')} lost to weight</p>}
        {onVehicle ? (
          <div className="switch" role="group" aria-label="What are you loading">
            <button type="button" aria-pressed={kind === 'truck'} onClick={() => onVehicle('truck')}>
              Truck
            </button>
            <button type="button" aria-pressed={kind === 'container'} onClick={() => onVehicle('container')}>
              Container
            </button>
          </div>
        ) : (
          <p className="road-note">Lands {dayLabel(plan.today, plan.landDay)}</p>
        )}
      </div>
    </section>
  );
}

/** New pallets fly in from the stack they came from. */
function useFlight(plan: Plan) {
  const box = useRef<HTMLDivElement>(null);
  const known = useRef<Set<string> | null>(null);
  useLayoutEffect(() => {
    const before = known.current;
    known.current = new Set(plan.pallets.map((pallet) => pallet.id));
    if (!before || calmMotion()) return;
    const fresh = plan.pallets.filter((pallet) => !before.has(pallet.id));
    fresh.forEach((pallet, i) => {
      const tile = box.current?.querySelector(`[data-pallet="${pallet.id}"]`);
      const yard = document.querySelector(`[data-yard="${pallet.grower}-${pallet.parts[0].size}"]`);
      if (!tile || !yard) return;
      const to = tile.getBoundingClientRect();
      const from = yard.getBoundingClientRect();
      const x = from.left + from.width / 2 - to.left - to.width / 2;
      const y = from.top + from.height / 2 - to.top - to.height / 2;
      tile.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(0.6)`, zIndex: 5 },
          { transform: `translate(${x * 0.4}px, ${y * 0.4 - 14}px) scale(1.12)`, zIndex: 5, offset: 0.6 },
          { transform: 'none', zIndex: 5 },
        ],
        { duration: 480, delay: Math.min(i, 24) * 35, easing: 'cubic-bezier(0.3, 0.6, 0.3, 1)', fill: 'backwards' },
      );
    });
  }, [plan]);
  return box;
}
