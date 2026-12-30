import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from 'react';
import { dayLabel, lastDayOf } from '../engine/calendar';
import { palletCount, palletsText } from '../engine/coach';
import type { View } from '../engine/derive';
import type { Lane } from '../engine/lanes';
import type { PackId, Plan, Size } from '../engine/types';
import type { Outcome } from '../state/actions';
import {
  type Column,
  MOST_CUSTOMERS,
  MOST_GROWERS,
  addArrival,
  addCustomer,
  addGrower,
  columnsOf,
  emptied,
  loadedOf,
  paste,
  removeColumn,
  renameColumn,
  repackSize,
  toNumber,
} from '../state/numbers';
import { CheckIcon, CloseIcon, PlusIcon } from './icons';
import { Kiwi } from './kiwi';
import { statusOf } from './Lanes';

interface Props {
  plan: Plan;
  view: View;
  onAct: (outcome: Outcome, key?: string) => void;
  onSample: () => void;
}

const GROUPS: { id: Column['group']; name: string }[] = [
  { id: 'have', name: 'You have, in cases' },
  { id: 'sales', name: 'You sell, in cases a day' },
  { id: 'ready', name: 'Growers, in pallets' },
];

/** The same rows as the picture, in numbers. Type, or paste a block from Excel. */
export function Numbers({ plan, view, onAct, onSample }: Props) {
  const table = useRef<HTMLTableElement>(null);
  const columns = columnsOf(plan);
  const own = (next: Plan, text: string, key?: string) => onAct({ plan: next, text }, key);

  const cellAt = (row: number, column: number) =>
    table.current?.querySelector<HTMLInputElement>(`input[data-cell="${row}-${column}"]`);
  const placeOf = (target: EventTarget) => (target as HTMLElement).dataset?.cell?.split('-').map(Number);

  const onKeyDown = (event: KeyboardEvent) => {
    const place = placeOf(event.target);
    const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!place || !step) return;
    event.preventDefault();
    const next = cellAt(place[0] + step, place[1]);
    next?.focus();
    next?.select();
  };
  const onPaste = (event: ClipboardEvent) => {
    const place = placeOf(event.target);
    const text = event.clipboardData.getData('text');
    if (!place || !/[\t\n]/.test(text.trimEnd())) return;
    event.preventDefault();
    const { plan: next, cells } = paste(plan, text, place[0], place[1]);
    own(next, `${cells} numbers pasted.`);
    (event.target as HTMLInputElement).blur();
  };

  return (
    <main className="numbers">
      <div className="numbers-head">
        <p>Type your own numbers, or copy a block in Excel and paste it in the first cell. The picture follows.</p>
        <div className="numbers-tools">
          <button type="button" className="button" onClick={() => own(emptied(plan), 'All numbers are at zero. Fill in your own.')}>
            Empty the table
          </button>
          {!plan.sample && (
            <button type="button" className="button" onClick={onSample}>
              Back to the sample
            </button>
          )}
        </div>
      </div>
      <div className="numbers-scroll">
        <table ref={table} onKeyDown={onKeyDown} onPaste={onPaste}>
          <thead>
            <tr className="groups">
              <th scope="col" rowSpan={2} className="stick">
                Size
              </th>
              <th scope="col" rowSpan={2}>
                Case
              </th>
              {GROUPS.map((group) => (
                <th key={group.id} scope="colgroup" colSpan={columns.filter((column) => column.group === group.id).length} className="starts">
                  <span className="group-name">
                    {group.name}
                    <Adder plan={plan} group={group.id} onAdd={own} />
                  </span>
                </th>
              ))}
              <th scope="colgroup" colSpan={3} className="starts">
                <span className="group-name">Result</span>
              </th>
            </tr>
            <tr>
              {columns.map((column, i) => (
                <th key={column.id} scope="col" className={starts(columns, i)}>
                  <Title column={column} plan={plan} onChange={own} />
                </th>
              ))}
              <th scope="col" className="starts">
                On the truck
              </th>
              <th scope="col">Still needed</th>
              <th scope="col">Lasts until</th>
            </tr>
          </thead>
          <tbody>
            {view.lanes.map((lane, row) => {
              const { size } = lane;
              const needed = lane.ghosts.reduce((sum, ghost) => sum + ghost.pallets, 0);
              return (
                <tr key={size.id}>
                  <th scope="row" className="stick">
                    <span className="row-size">
                      <Kiwi size={size} scale={30} />
                      {size.id}
                    </span>
                  </th>
                  <td>
                    <PackPicker size={size} onPick={(pack) => own(repackSize(plan, size.id, pack), `Size ${size.id} comes in ${pack === 'box' ? '10 kg boxes' : '3 kg trays'} now.`)} />
                  </td>
                  {columns.map((column, c) => (
                    <td key={column.id} className={starts(columns, c)}>
                      <Cell
                        place={`${row}-${c}`}
                        name={`Size ${size.id}: ${column.says}`}
                        value={column.get(plan, size.id)}
                        onChange={(value) =>
                          own({ ...column.set(plan, size.id, value), sample: false }, 'Your number is in.', `cell-${row}-${column.id}`)
                        }
                      />
                    </td>
                  ))}
                  <td className="starts result">{palletsText(loadedOf(plan, size.id))}</td>
                  <td className="result">{needed > 0 ? palletCount(needed) : 'nothing'}</td>
                  <td className="result">
                    <Until plan={plan} view={view} lane={lane} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Rules plan={plan} onChange={own} />
    </main>
  );
}

function Until({ plan, view, lane }: { plan: Plan; view: View; lane: Lane }) {
  const { tone } = statusOf(plan, view, lane);
  const moment = lane.early[0]?.start ?? lane.reach;
  return (
    <span className={`status is-${tone}`}>
      {tone === 'good' ? <CheckIcon /> : <i />}
      {Number.isFinite(moment) && !lane.idle ? dayLabel(plan.today, lastDayOf(moment)) : 'no sales'}
    </span>
  );
}

const starts = (columns: Column[], i: number) => (i === 0 || columns[i - 1].group !== columns[i].group ? 'starts' : undefined);

type Change = (next: Plan, text: string, key?: string) => void;

function Adder({ plan, group, onAdd }: { plan: Plan; group: Column['group']; onAdd: Change }) {
  const add = {
    have: { name: 'Truck', full: plan.arrivals.length >= 3, go: () => onAdd(addArrival(plan), 'New truck on its way. Drag it to its day in the picture.') },
    sales: { name: 'Customer', full: plan.customers.length >= MOST_CUSTOMERS, go: () => onAdd(addCustomer(plan), 'New customer added.') },
    ready: { name: 'Grower', full: plan.growers.length >= MOST_GROWERS, go: () => onAdd(addGrower(plan), 'New grower added.') },
  }[group];
  if (add.full) return null;
  return (
    <button type="button" className="adder" onClick={add.go}>
      <PlusIcon />
      {add.name}
    </button>
  );
}

function Title({ column, plan, onChange }: { column: Column; plan: Plan; onChange: Change }) {
  const [kind] = column.id.split('-');
  const named = kind === 'customer' || kind === 'grower';
  const last = (kind === 'grower' && plan.growers.length === 1) || (kind === 'customer' && plan.customers.length === 1);
  if (!named && kind !== 'arrival') return column.title;
  return (
    <span className="title">
      {named ? (
        <input
          value={column.title}
          aria-label="Name"
          onChange={(event) => onChange(renameColumn(plan, column.id, event.target.value), 'Name changed.', `name-${column.id}`)}
        />
      ) : (
        column.title
      )}
      {!last && (
        <button
          type="button"
          className="remove"
          aria-label={`Remove ${column.title}`}
          onClick={() => onChange(removeColumn(plan, column.id), `${column.title} removed.`)}
        >
          <CloseIcon />
        </button>
      )}
    </span>
  );
}

function PackPicker({ size, onPick }: { size: Size; onPick: (pack: PackId) => void }) {
  return (
    <select value={size.pack} aria-label={`Size ${size.id}: packed in`} onChange={(event) => onPick(event.target.value as PackId)}>
      <option value="tray">3 kg</option>
      <option value="box">10 kg</option>
    </select>
  );
}

/** Keeps what you type as you type it, and only passes on real numbers. `late` waits until you leave the field. */
function Cell({ value, name, place, late = false, onChange }: { value: number; name: string; place?: string; late?: boolean; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const typed = draft === null ? null : toNumber(draft);
  return (
    <input
      className="cell"
      inputMode="decimal"
      data-cell={place}
      aria-label={name}
      aria-invalid={(draft !== null && typed === null) || undefined}
      value={draft ?? String(value)}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = toNumber(event.target.value);
        if (next !== null && !late) onChange(next);
      }}
      onBlur={() => {
        if (late && typed !== null && typed !== value) onChange(typed);
        setDraft(null);
      }}
      onKeyDown={(event) => late && event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}

/** The few rules behind the picture. */
function Rules({ plan, onChange }: { plan: Plan; onChange: Change }) {
  const { vehicle } = plan;
  const set = (change: Partial<Plan>, text: string, key: string) => onChange({ ...plan, ...change, sample: false }, text, key);
  const between = (value: number, from: number, to: number) => Math.min(to, Math.max(from, Math.round(value)));
  return (
    <section className="rules" aria-label="Rules">
      <h2>Rules</h2>
      <label>
        Fruit stays good for
        <Cell
          name="Selling days fruit stays good after landing"
          late
          value={plan.shelfDays}
          onChange={(value) => set({ shelfDays: between(value, 2, 60) }, 'Shelf life changed.', 'shelf')}
        />
        selling days after it lands
      </label>
      <label>
        Keep
        <Cell
          name="Spare days"
          late
          value={plan.spareDays}
          onChange={(value) => set({ spareDays: between(value, 0, 10) }, 'Spare days changed.', 'spare')}
        />
        spare days, in case the next truck is late
      </label>
      <label>
        A {vehicle.kind} holds
        <Cell
          name="Pallet spots"
          late
          value={vehicle.rows * 2}
          onChange={(value) => {
            const rows = between(value / 2, 1, 17);
            set({ vehicle: { ...vehicle, rows }, pallets: plan.pallets.slice(0, rows * 2) }, 'Pallet spots changed.', 'spots');
          }}
        />
        pallets
      </label>
      <label>
        and carries
        <Cell
          name="Most weight in kilos"
          late
          value={vehicle.maxKg}
          onChange={(value) => set({ vehicle: { ...vehicle, maxKg: between(value, 500, 60000) } }, 'Weight limit changed.', 'weight')}
        />
        kg
      </label>
    </section>
  );
}
