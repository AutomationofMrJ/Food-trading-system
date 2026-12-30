import type { CSSProperties } from 'react';
import { packOf } from '../engine/catalog';
import { type View, laneOf } from '../engine/derive';
import { freeLayersOf, kgOf, packIdOf, sizeOf } from '../engine/load';
import type { Pallet, Part, Plan, SizeId } from '../engine/types';
import { type Outcome, lasts, repack, unload } from '../state/actions';
import { Sticker, layersText, shadeOf } from './kiwi';
import { Panel, Slider } from './Panel';

interface Props {
  plan: Plan;
  view: View;
  pallet: Pallet;
  onAct: (outcome: Outcome, key?: string) => void;
  onClose: () => void;
}

/** One pallet from the side. Let two slow sizes share it, and slide where one ends and the other starts. */
export function PalletPanel({ plan, view, pallet, onAct, onClose }: Props) {
  const grower = plan.growers.find((g) => g.id === pallet.grower);
  const pack = packOf(sizeOf(plan, pallet.parts[0].size));
  const [main, partner] = pallet.parts;
  const room = freeLayersOf(plan, pallet);
  const step = pack.layerStep;

  /** Layers of a size this grower can put on this pallet, counting what is on it already. */
  const canGive = (id: SizeId) => {
    const here = pallet.parts.find((part) => part.size === id)?.layers ?? 0;
    const layers = (view.left[pallet.grower]?.[id] ?? 0) * pack.layers + here;
    return Math.min(pack.layers, Math.floor((layers + 1e-6) / step) * step);
  };
  const reload = (parts: Part[], key?: string) => onAct(repack(plan, pallet.id, parts), key);

  const share = (id: SizeId | null) => {
    if (id === null) return reload([{ size: main.size, layers: canGive(main.size) }]);
    const most = canGive(id);
    const half = Math.round(pack.layers / 2 / step) * step;
    const wanted = main.layers < pack.layers ? pack.layers - main.layers : half;
    const theirs = Math.min(wanted, most);
    reload([
      { size: main.size, layers: Math.min(main.layers, pack.layers - theirs) },
      { size: id, layers: theirs },
    ]);
  };
  const others = plan.sizes.filter((s) => s.id !== main.size && s.pack === packIdOf(plan, pallet));

  return (
    <Panel name={`Pallet from ${grower?.name}`} onClose={onClose} title={<h2 className="panel-title">Pallet from {grower?.name}</h2>}>
      <div className="side" aria-hidden="true">
        {room > 0 && <span className="side-room" style={{ flexGrow: room }} />}
        {[...pallet.parts].reverse().map((part) => (
          <span
            key={part.size}
            className="side-part"
            style={{ flexGrow: part.layers, '--shade': shadeOf(part.size), '--layers': part.layers } as CSSProperties}
          >
            <Sticker size={part.size} />
          </span>
        ))}
        <span className="side-wood" />
      </div>
      <ul className="side-list">
        {[...pallet.parts].reverse().map((part) => {
          const lane = laneOf(view, part.size);
          return (
            <li key={part.size}>
              <b>{part.size}</b>: {layersText(sizeOf(plan, part.size), part.layers)}.{' '}
              {lane.oldCases > 0 ? `Some get too old.` : `${lasts(plan, part.size, view)}.`}
            </li>
          );
        })}
        {room > 0 && <li className="is-short">Room for {room} more layers. You pay for the whole spot.</li>}
        <li className="soft">{Math.round(kgOf(plan, pallet))} kg on the scale.</li>
      </ul>

      <section className="group">
        <h3>Share it with</h3>
        <div className="picks" role="group" aria-label="Share this pallet with">
          <button type="button" className="pick" aria-pressed={!partner} onClick={() => partner && share(null)}>
            Nobody
          </button>
          {others.map((other) => (
            <button
              key={other.id}
              type="button"
              className="pick"
              aria-pressed={partner?.size === other.id}
              disabled={canGive(other.id) < step}
              onClick={() => share(other.id)}
            >
              {other.id}
            </button>
          ))}
        </div>
        {partner && pallet.parts.length === 2 && (
          <Slider
            name={`${partner.size} on top`}
            value={partner.layers}
            shown={`${partner.layers} layers`}
            min={step}
            max={Math.min(pack.layers - step, canGive(partner.size))}
            step={step}
            onChange={(layers) =>
              reload(
                [
                  { size: main.size, layers: Math.min(pack.layers - layers, canGive(main.size)) },
                  { size: partner.size, layers },
                ],
                `split-${pallet.id}`,
              )
            }
          />
        )}
      </section>

      <button
        type="button"
        className="button"
        onClick={() => {
          onAct(unload(plan, [pallet.id]));
          onClose();
        }}
      >
        Take it off the {plan.vehicle.kind}
      </button>
    </Panel>
  );
}
