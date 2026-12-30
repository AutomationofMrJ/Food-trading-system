import { useMemo, useState } from 'react';
import { dayLabel, lastDayOf } from '../engine/calendar';
import { casesPerPallet, packOf } from '../engine/catalog';
import { palletsText } from '../engine/coach';
import { type View, laneOf } from '../engine/derive';
import { needDayOf } from '../engine/lanes';
import { canStillLoad, standIns } from '../engine/planner';
import type { Customer, Plan, Size } from '../engine/types';
import { type Outcome, dropExtra, replace, sellExtra, setSales, unitsOf } from '../state/actions';
import { CloseIcon } from './icons';
import { Kiwi } from './kiwi';
import { Panel, Slider } from './Panel';

interface Props {
  plan: Plan;
  view: View;
  size: Size;
  /** In practice the sales are given. */
  fixed: boolean;
  onAct: (outcome: Outcome, key?: string) => void;
  onClose: () => void;
}

/** One size: what customers take, what fills in when it runs out, and one-off sales. */
export function SizePanel({ plan, view, size, fixed, onAct, onClose }: Props) {
  const lane = laneOf(view, size.id);
  const pack = packOf(size);
  const unit = pack.id === 'box' ? 'boxes' : 'trays';
  // One scale for all customers, so you see who takes most. It stays put while you drag.
  const [most] = useState(() => {
    const largest = Math.max(...plan.customers.map((customer) => customer.perDay[size.id] ?? 0));
    return Math.max(40, Math.ceil((largest * 1.7) / 20) * 20);
  });
  return (
    <Panel
      name={`Size ${size.id}`}
      onClose={onClose}
      title={
        <h2 className="panel-title">
          <Kiwi size={size} scale={52} />
          Size {size.id}
        </h2>
      }
    >
      <p className="soft">
        {size.gramsFrom} to {size.gramsTo} g each. Packed in {pack.name === '10 kg box' ? '10 kg boxes' : '3 kg trays'},{' '}
        {casesPerPallet(size)} on a pallet.
      </p>

      <section className="group">
        <h3>
          Sold per day <b>{Math.round(lane.perDay)}</b>
        </h3>
        {!fixed &&
          plan.customers.map((customer) => (
            <Sales key={customer.id} plan={plan} size={size} customer={customer} most={most} onAct={onAct} />
          ))}
        <p className="soft">
          One pallet lasts{' '}
          {lane.perDay > 0 ? `${palletsText(casesPerPallet(size) / lane.perDay)} days` : 'for ever, nobody buys it'}.
        </p>
      </section>

      <StandIns plan={plan} view={view} size={size} onAct={onAct} />
      <ExtraSales plan={plan} size={size} unit={unit} onAct={onAct} />
    </Panel>
  );
}

interface SalesProps {
  plan: Plan;
  size: Size;
  customer: Customer;
  most: number;
  onAct: Props['onAct'];
}

function Sales({ plan, size, customer, most, onAct }: SalesProps) {
  const value = customer.perDay[size.id] ?? 0;
  return (
    <Slider
      name={customer.name}
      value={value}
      shown={String(value)}
      max={Math.max(most, value)}
      onChange={(perDay) => onAct(setSales(plan, customer.id, size.id, perDay), `sales-${customer.id}-${size.id}`)}
    />
  );
}

function StandIns({ plan, view, size, onAct }: { plan: Plan; view: View; size: Size; onAct: Props['onAct'] }) {
  const lane = laneOf(view, size.id);
  const current = plan.swaps[size.id];
  const early = lane.early.length > 0;
  const stuck = lane.missingCases > 0 && !canStillLoad(plan, view, size.id);
  const until = current?.until ?? (early || !stuck ? 'landing' : 'next');
  const choices = useMemo(() => {
    const { [size.id]: _, ...swaps } = plan.swaps;
    const free = { ...plan, swaps };
    return standIns(free, size.id, until);
  }, [plan, size.id, until]);
  if (!current && !early && !stuck) return null;

  const end = dayLabel(plan.today, lastDayOf(until === 'landing' ? plan.landDay : needDayOf(plan)));
  const options = [...new Set([...(current ? [current.use] : []), ...choices])];
  return (
    <section className="group">
      <h3>When {size.id} runs out</h3>
      {options.length === 0 ? (
        <p className="soft">No other size has enough to fill in. Call your customers, or buy a little nearby.</p>
      ) : (
        <>
          <div className="picks" role="group" aria-label={`When ${size.id} runs out`}>
            <button type="button" className="pick" aria-pressed={!current} onClick={() => onAct(replace(plan, size.id, null))}>
              Sell nothing
            </button>
            {options.map((use) => (
              <button
                key={use}
                type="button"
                className="pick"
                aria-pressed={current?.use === use}
                onClick={() => onAct(replace(plan, size.id, use, until))}
              >
                Sell {use}
              </button>
            ))}
          </div>
          <p className="soft">Until {end}. Tell the customer first.</p>
        </>
      )}
    </section>
  );
}

function ExtraSales({ plan, size, unit, onAct }: { plan: Plan; size: Size; unit: string; onAct: Props['onAct'] }) {
  const step = packOf(size).casesPerLayer;
  const [cases, setCases] = useState(step * 5);
  const [day, setDay] = useState(1);
  const sales = plan.extraSales.map((sale, index) => ({ ...sale, index })).filter((sale) => sale.size === size.id);
  return (
    <section className="group">
      <h3>Extra sale</h3>
      <form
        className="extra"
        onSubmit={(event) => {
          event.preventDefault();
          if (cases > 0) onAct(sellExtra(plan, size.id, day, cases));
        }}
      >
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={cases || ''}
          aria-label={`How many ${unit}`}
          onChange={(event) => setCases(Math.max(0, Math.round(Number(event.target.value))))}
        />
        <span>{unit} on</span>
        <select value={day} aria-label="Day" onChange={(event) => setDay(Number(event.target.value))}>
          {Array.from({ length: plan.nextDay + 1 }, (_, n) => (
            <option key={n} value={n}>
              {dayLabel(plan.today, n)}
            </option>
          ))}
        </select>
        <button type="submit" className="button">
          Plan it
        </button>
      </form>
      {sales.length > 0 && (
        <ul className="sales">
          {sales.map((sale) => (
            <li key={sale.index}>
              {unitsOf(plan, sale.size, sale.cases)} on {dayLabel(plan.today, sale.day)}
              <button
                type="button"
                className="tool"
                aria-label={`Remove the extra sale on ${dayLabel(plan.today, sale.day)}`}
                onClick={(event) => {
                  // This button is about to go, so keep the keyboard in the panel.
                  event.currentTarget.closest<HTMLElement>('.panel')?.focus({ preventScroll: true });
                  onAct(dropExtra(plan, sale.index));
                }}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
