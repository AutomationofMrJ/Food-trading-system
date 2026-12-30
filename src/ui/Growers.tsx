import type { CSSProperties } from 'react';
import { palletsText } from '../engine/coach';
import type { View } from '../engine/derive';
import type { Grower, GrowerId, PackId, Part, Plan, SizeId } from '../engine/types';
import { PalletTop, Sticker } from './kiwi';

interface Props {
  plan: Plan;
  view: View;
  hot: SizeId | null;
  onHot: (size: SizeId | null) => void;
  onLoad: (size: SizeId, grower: GrowerId) => void;
  onPreview: (load: { size: SizeId; grower: GrowerId } | null) => void;
  onToggleGrower: (grower: GrowerId) => void;
}

/** What each grower has ready. Tap a stack and one pallet goes on the truck. */
export function Growers({ plan, view, hot, onHot, onLoad, onPreview, onToggleGrower }: Props) {
  const hasFruit = Object.values(view.world.ready).some((ready) => Object.values(ready).some((pallets) => pallets > 0));
  return (
    <section
      className="zone growers"
      aria-label="Ready at the growers"
      style={{ '--growers': plan.growers.length } as CSSProperties}
    >
      <div className="grower-heads">
        <span className="zone-name">Growers</span>
        {plan.growers.map((grower) => {
          const on = plan.pallets.filter((pallet) => pallet.grower === grower.id).length;
          const joins = !plan.skipped.includes(grower.id);
          return (
            <button
              key={grower.id}
              type="button"
              role="switch"
              aria-checked={joins}
              className="grower"
              onClick={() => onToggleGrower(grower.id)}
              title={joins ? `Leave ${grower.name} out this time` : `Let ${grower.name} join again`}
            >
              <span className="grower-name">
                {grower.name}
                <i className="toggle" />
              </span>
              <span className="grower-note">{joins ? (on > 0 ? `${on} on the truck` : grower.place) : 'left out'}</span>
            </button>
          );
        })}
      </div>
      {plan.sizes.map((size) => (
        <div
          key={size.id}
          className={`yard-row${hot === size.id ? ' is-hot' : ''}`}
          data-size={size.id}
          onPointerEnter={() => onHot(size.id)}
          onPointerLeave={() => onHot(null)}
        >
          <Sticker size={size.id} />
          {plan.growers.map((grower) => (
            <Stack
              key={grower.id}
              grower={grower}
              size={size.id}
              pack={size.pack}
              ready={view.world.ready[grower.id]?.[size.id] ?? 0}
              left={view.left[grower.id]?.[size.id] ?? 0}
              onLoad={onLoad}
              onPreview={onPreview}
            />
          ))}
        </div>
      ))}
      <p className="zone-foot">{hasFruit ? 'Tap a stack to load one pallet.' : 'What your growers have ready shows up here.'}</p>
    </section>
  );
}

const MOST_TILES = 8;

function Stack(props: {
  grower: Grower;
  size: SizeId;
  pack: PackId;
  ready: number;
  left: number;
  onLoad: Props['onLoad'];
  onPreview: Props['onPreview'];
}) {
  const { grower, size, pack, ready, left, onLoad, onPreview } = props;
  const parts: Part[] = [{ size, layers: 1 }];
  const whole = Math.max(0, Math.floor(left + 1e-6));
  const rest = Math.max(0, left) - whole;
  const taken = Math.max(0, Math.round(ready - whole - (rest > 0.01 ? 1 : 0)));
  const many = Math.ceil(ready) > MOST_TILES;
  const name = `${grower.name}, size ${size}: ${left > 0.01 ? `${palletsText(left)} ready` : 'none left'}`;

  return (
    <button
      type="button"
      className={`stack${left < -0.01 ? ' is-over' : ''}`}
      data-yard={`${grower.id}-${size}`}
      disabled={left <= 0.01}
      aria-label={left > 0.01 ? `${name}. Load one pallet.` : name}
      onClick={() => {
        onPreview(null);
        onLoad(size, grower.id);
      }}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onPreview({ size, grower: grower.id })}
      onPointerLeave={() => onPreview(null)}
      onFocus={(event) => event.currentTarget.matches(':focus-visible') && onPreview({ size, grower: grower.id })}
      onBlur={() => onPreview(null)}
    >
      {left < -0.01 && <span className="stack-over">{palletsText(-left)} too many</span>}
      {ready > 0 &&
        (many ? (
          <>
            {left > 0.01 && <PalletTop parts={parts} pack={pack} plain />}
            <span className="stack-count">{palletsText(Math.max(0, left))}</span>
          </>
        ) : (
          <>
            {Array.from({ length: whole }, (_, i) => (
              <PalletTop key={i} parts={parts} pack={pack} plain />
            ))}
            {rest > 0.01 && (
              <span className="pallet-rest" style={{ '--part': rest } as CSSProperties}>
                <PalletTop parts={parts} pack={pack} plain />
              </span>
            )}
            {Array.from({ length: taken }, (_, i) => (
              <span key={`taken-${i}`} className="pallet-taken" />
            ))}
          </>
        ))}
    </button>
  );
}
