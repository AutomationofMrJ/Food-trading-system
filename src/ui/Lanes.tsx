import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Outcome, type TruckId, daysFor, lasts, moveTruck, pullRow, unitsOf } from '../state/actions';
import type { Change } from '../state/usePlanner';
import { dateOfDay, dayLabel, lastDayOf } from '../engine/calendar';
import { palletCount, palletsText } from '../engine/coach';
import { type View, laneOf } from '../engine/derive';
import type { Block, Lane } from '../engine/lanes';
import type { Plan, SizeId } from '../engine/types';
import { CheckIcon, PlayIcon, PlusIcon, StopIcon, TruckIcon } from './icons';
import { Kiwi, Sticker, shadeOf } from './kiwi';
import { calmMotion, plural } from './tools';

interface Props {
  plan: Plan;
  view: View;
  change: Change | null;
  /** The board as it would look after the thing you point at. */
  preview: View | null;
  hot: SizeId | null;
  /** Rows the coach is talking about. */
  advised: SizeId[];
  /** Is it a problem, or a chance? */
  tone: 'needed' | 'nice';
  /** In practice the trucks stay on their day. */
  fixed: boolean;
  onHot: (size: SizeId | null) => void;
  onAct: (outcome: Outcome, key?: string) => void;
  onLoad: (size: SizeId) => void;
  onUnload: (size: SizeId) => void;
  onOpenSize: (size: SizeId) => void;
}

/** Days on screen. A row that lasts longer runs off the edge. */
export const horizonOf = (view: View): number => Math.ceil(Math.max(view.oldDay + 2, view.needDay + 4));

const percent = (day: number, horizon: number) => `${(Math.min(day, horizon) / horizon) * 100}%`;
const span = (start: number, end: number, horizon: number): CSSProperties => ({
  left: percent(start, horizon),
  width: `${((Math.min(end, horizon) - Math.min(start, horizon)) / horizon) * 100}%`,
});

export function Lanes(props: Props) {
  const { plan, view, preview, advised, onHot } = props;
  const horizon = horizonOf(view);
  const body = useRef<HTMLDivElement>(null);
  const [point, setPoint] = useState<{ day: number; size: SizeId | null; y: number } | null>(null);
  const play = usePlay(horizon, body);

  const follow = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.buttons > 0 || !body.current) return setPoint(null);
    const box = body.current.getBoundingClientRect();
    const day = ((event.clientX - box.left) / box.width) * horizon;
    const row = (event.target as Element).closest<HTMLElement>('[data-size]');
    if (day < 0 || day >= horizon) return setPoint(null);
    setPoint({ day, size: row?.dataset.size ?? null, y: event.clientY - box.top });
  };

  return (
    <section className="zone lanes" aria-label="How long each size lasts" onPointerMove={follow} onPointerLeave={() => setPoint(null)}>
      <Axis {...props} horizon={horizon} now={play.day} pointed={point ? Math.floor(point.day) : null} />
      <div className="backdrop" ref={body} aria-hidden="true">
        <Weeks plan={plan} horizon={horizon} />
        <span className="safe" style={span(view.needDay, view.oldDay, horizon)} />
        {plan.arrivals.map((arrival) => (
          <span key={arrival.id} className="line of-coming" style={{ left: percent(arrivalDay(view, arrival.id), horizon) }} />
        ))}
        <span className="line of-this" style={{ left: percent(plan.landDay, horizon) }} />
        <span className="line of-next" style={{ left: percent(plan.nextDay, horizon) }} />
      </div>
      {view.lanes.map((lane, i) => (
        <Row
          key={lane.size.id}
          {...props}
          line={i + 2}
          lane={lane}
          horizon={horizon}
          ahead={preview && laneOf(preview, lane.size.id)}
          lit={advised.includes(lane.size.id)}
          emptyNow={play.day !== null && isEmptyOn(lane, play.day)}
          onHot={onHot}
        />
      ))}
      <div className={`overlay${play.day === null ? '' : ' is-playing'}`} aria-hidden="true">
        <span className="gone" />
        {point && <span className="hairline" style={{ left: percent(point.day, horizon) }} />}
        {point?.size && <Tip plan={plan} lane={laneOf(view, point.size)} day={point.day} y={point.y} horizon={horizon} />}
      </div>
      <div className="zone-foot legend">
        <span className="key">
          <i className="swatch is-store" /> In store
        </span>
        <span className="key">
          <i className="swatch is-coming" /> On its way
        </span>
        <span className="key">
          <i className="swatch is-load" /> On this truck
        </span>
        <span className="key">
          <i className="swatch is-ghost" /> Still needed
        </span>
        <span className="key">
          <i className="swatch is-empty" /> Nothing to sell
        </span>
        <span className="key">
          <i className="swatch is-old" /> Too old
        </span>
        <button type="button" className="play" onClick={play.toggle}>
          {play.day === null ? <PlayIcon /> : <StopIcon />}
          {play.day === null ? 'Play the days' : 'Stop'}
        </button>
      </div>
    </section>
  );
}

const arrivalDay = (view: View, id: string): number => view.world.arrivals.find((arrival) => arrival.id === id)?.day ?? 0;

const isEmptyOn = (lane: Lane, day: number): boolean =>
  [...lane.early, ...lane.late].some((gap) => gap.start < day + 0.6 && gap.end > day + 0.4);

/** Runs a day cursor over the board, so you see the fruit being sold. */
function usePlay(horizon: number, body: React.RefObject<HTMLDivElement | null>) {
  const [day, setDay] = useState<number | null>(null);
  const playing = day !== null;
  useEffect(() => {
    const lanes = body.current?.parentElement;
    if (!playing || !lanes) return;
    const calm = calmMotion();
    const started = performance.now();
    let frame = 0;
    const tick = (time: number) => {
      const at = (time - started) / 550;
      if (at >= horizon) return setDay(null);
      lanes.style.setProperty('--now', String((calm ? Math.floor(at) : at) / horizon));
      setDay(Math.floor(at));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      lanes.style.removeProperty('--now');
    };
  }, [playing, horizon, body]);
  return { day, toggle: () => setDay(playing ? null : 0) };
}

function Weeks({ plan, horizon }: { plan: Plan; horizon: number }) {
  const days = Array.from({ length: Math.ceil(horizon) }, (_, day) => day);
  return days
    .filter((day) => day > 0 && dateOfDay(plan.today, day).getDay() === 1)
    .map((day) => <span key={day} className="line of-week" style={{ left: percent(day, horizon) }} />);
}

/* ---------- The days on top, and the trucks you can drag ---------- */

function Axis({ plan, view, horizon, now, pointed, fixed, onAct }: Props & { horizon: number; now: number | null; pointed: number | null }) {
  const days = Array.from({ length: Math.ceil(horizon) }, (_, day) => day);
  const marked = now ?? pointed;
  const [track, width] = useWidth();
  const lands = [...plan.arrivals.map((arrival) => arrivalDay(view, arrival.id)), plan.landDay, plan.nextDay];
  /** Pixels between this truck and the one before it: the room for its name. */
  const roomFor = (day: number) => ((day - Math.max(...lands.filter((other) => other < day))) / horizon) * width;
  return (
    <div className="axis">
      <div className="axis-track" ref={track}>
        {plan.arrivals.map((arrival) => (
          <Marker
            key={arrival.id}
            plan={plan}
            which={{ arrival: arrival.id }}
            day={arrivalDay(view, arrival.id)}
            horizon={horizon}
            name="On its way"
            short=""
            room={roomFor(arrivalDay(view, arrival.id))}
            fixed={fixed}
            onAct={onAct}
          />
        ))}
        <Marker
          plan={plan}
          which="land"
          day={plan.landDay}
          horizon={horizon}
          name={`This ${plan.vehicle.kind}`}
          short="This"
          room={roomFor(plan.landDay)}
          fixed={fixed}
          onAct={onAct}
        />
        <Marker
          plan={plan}
          which="next"
          day={plan.nextDay}
          horizon={horizon}
          name="Next truck"
          short="Next"
          room={roomFor(plan.nextDay)}
          fixed={fixed}
          onAct={onAct}
        />
        <span className="safe-name" style={span(view.needDay, view.oldDay, horizon)}>
          <b>
            End <span className="wide-only">every row </span>here
          </b>
        </span>
        {days.map((day) => {
          const [weekday, date, month] = dayLabel(plan.today, day).split(' ');
          const classes = ['day', weekday === 'Mon' && 'is-monday', day === 0 && 'is-today', day === marked && 'is-marked'];
          return (
            <span key={day} className={classes.filter(Boolean).join(' ')} style={span(day, day + 1, horizon)}>
              <span>{day === 0 ? 'Today' : weekday}</span>
              <span>{date === '1' && width / horizon > 32 ? `1 ${month}` : date}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!box.current) return;
    setWidth(box.current.clientWidth);
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return [box, width] as const;
}

/** As much of a truck's name as fits: the whole name, one word, or only the picture. */
function nameThatFits(name: string, short: string, room: number): { text: string; picture: boolean } {
  const textWidth = (text: string) => text.length * 6.8;
  if (textWidth(name) + 50 <= room) return { text: name, picture: true };
  if (short && textWidth(short) + 50 <= room) return { text: short, picture: true };
  if (short && textWidth(short) + 16 <= room) return { text: short, picture: false };
  return { text: '', picture: true };
}

interface MarkerProps {
  plan: Plan;
  which: TruckId;
  day: number;
  horizon: number;
  name: string;
  short: string;
  room: number;
  fixed: boolean;
  onAct: Props['onAct'];
}

function Marker({ plan, which, day, horizon, name, short, room, fixed, onAct }: MarkerProps) {
  const shown = nameThatFits(name, short, room);
  const drag = useRef<{ x: number; perDay: number; day: number; key: string } | null>(null);
  const [from, to] = daysFor(plan, which);
  const kind = typeof which === 'string' ? which : 'coming';

  const move = (to: number, key?: string) => onAct(moveTruck(plan, which, to), key);
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    move(day + step);
  };
  return (
    <button
      type="button"
      role="slider"
      className={`marker of-${kind}`}
      style={{ left: percent(day, horizon) }}
      disabled={fixed}
      aria-label={`${name} lands`}
      aria-valuemin={from}
      aria-valuemax={to}
      aria-valuenow={day}
      aria-valuetext={dayLabel(plan.today, day)}
      onKeyDown={keys}
      onPointerDown={(event) => {
        const track = event.currentTarget.parentElement;
        if (event.button !== 0 || !track) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, perDay: track.clientWidth / horizon, day, key: `truck-${event.timeStamp}` };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const { x, perDay, day: start, key } = drag.current;
        move(start + (event.clientX - x) / perDay, key);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {shown.text && <span className="marker-name">{shown.text}</span>}
      {shown.picture && <TruckIcon />}
    </button>
  );
}

/* ---------- One size, one row ---------- */

interface RowProps extends Props {
  /** Grid line it starts on. */
  line: number;
  lane: Lane;
  ahead: Lane | null;
  horizon: number;
  lit: boolean;
  emptyNow: boolean;
}

function Row(props: RowProps) {
  const { plan, view, change, line, lane, ahead, horizon, hot, lit, tone, emptyNow, onHot, onLoad, onOpenSize } = props;
  const { size } = lane;
  // While you point at something, the row already shows what it would do.
  const shown = ahead ?? lane;
  const now = new Map(lane.blocks.map((block) => [block.key, block]));
  const isNew = (block: Block) => ahead !== null && now.get(block.key)?.pallets !== block.pallets;
  const classes = ['row', hot === size.id && 'is-hot', lit && `is-${tone}`, emptyNow && 'is-empty-now'].filter(Boolean).join(' ');
  const needed = lane.ghosts.reduce((sum, ghost) => sum + ghost.pallets, 0);

  return (
    <div
      className={classes}
      data-size={size.id}
      style={{ gridRow: line, '--shade': shadeOf(size.id) } as CSSProperties}
      onPointerEnter={() => onHot(size.id)}
      onPointerLeave={() => onHot(null)}
    >
      <button type="button" className="label" onClick={() => onOpenSize(size.id)}>
        <Kiwi size={size} />
        <b className="label-size">
          <span className="spoken">Size </span>
          {size.id}
        </b>
        <span className="label-words">
          <span className="label-sales">{Math.round(lane.perDay)} a day</span>
          <Status plan={plan} view={view} lane={lane} />
        </span>
      </button>
      <div className="track">
        {[...shown.early, ...shown.late].map((gap) => (
          <span key={gap.start} className="empty" style={span(gap.start, gap.end, horizon)} />
        ))}
        {shown.early.length > 0 && (
          <button
            type="button"
            className="early"
            style={span(shown.early[0].start, shown.early.at(-1)!.end, horizon)}
            onClick={() => onOpenSize(size.id)}
            aria-label={`No ${size.id}s before the ${plan.vehicle.kind} lands. See what can fill in.`}
          />
        )}
        {shown.blocks.map((block) => (
          <BlockShape key={block.key} block={block} horizon={horizon} isNew={isNew(block)} />
        ))}
        {shown.ghosts.length > 0 && (
          <button
            type="button"
            className="ghosts"
            style={span(shown.ghosts[0].start, Math.max(shown.ghosts.at(-1)!.end, shown.ghosts[0].start + 0.6), horizon)}
            onClick={() => onLoad(size.id)}
            aria-label={`Load the next pallet of ${size.id}. ${palletCount(needed)} needed.`}
          >
            {shown.ghosts.map((ghost) => (
              <span key={ghost.start} className="ghost" style={{ flexGrow: Math.min(ghost.end, horizon) - Math.min(ghost.start, horizon) }}>
                <PlusIcon />
              </span>
            ))}
          </button>
        )}
        <Trail lane={shown} before={ahead ? lane.reach : change?.before[size.id]} n={change?.n ?? 0} horizon={horizon} />
        <Handle {...props} />
      </div>
    </div>
  );
}

function BlockShape({ block, horizon, isNew }: { block: Block; horizon: number; isNew: boolean }) {
  if (block.start >= horizon || block.end <= block.start) return null;
  const length = Math.min(block.end, horizon) - block.start;
  const old = block.oldFrom === null ? null : Math.max(0, (Math.min(block.oldFrom, horizon) - block.start) / length);
  return (
    <span
      className={`block is-${block.kind}${isNew ? ' is-new' : ''}${block.end > horizon ? ' runs-on' : ''}`}
      style={{ ...span(block.start, block.end, horizon), ...(block.kind === 'swap' && { '--shade': shadeOf(block.size) }) }}
    >
      {old !== null && old < 1 && <span className="old" style={{ left: `${old * 100}%` }} />}
      {block.kind === 'swap' && <Sticker size={block.size} />}
    </span>
  );
}

/** An arrow from where the row used to end to where it ends now. */
function Trail({ lane, before, n, horizon }: { lane: Lane; before?: number; n: number; horizon: number }) {
  if (before === undefined || lane.idle) return null;
  const from = Math.min(before, horizon);
  const to = Math.min(lane.reach, horizon);
  const days = lane.reach - before;
  if (!Number.isFinite(days) || Math.abs(days) < 0.05 || Math.abs(to - from) < 0.02) return null;
  const longer = days > 0;
  const amount = Math.abs(days) < 9.95 ? Math.abs(days).toFixed(1) : String(Math.round(Math.abs(days)));
  const right = Math.max(from, to);
  return (
    <span
      key={`${n}-${longer}`}
      className={`trail ${longer ? 'is-longer' : 'is-shorter'}${lane.covered ? ' is-fine' : ''}${right / horizon > 0.82 ? ' is-flipped' : ''}`}
      style={span(Math.min(from, to), right, horizon)}
    >
      <span className="delta">
        {longer ? '+' : '−'}
        {amount} {amount === '1.0' ? 'day' : 'days'}
      </span>
    </span>
  );
}

/** Pull the end of a row: longer loads pallets, shorter takes them off. */
function Handle({ plan, lane, horizon, onAct, onLoad, onUnload }: RowProps) {
  const drag = useRef<{ x: number; perDay: number; reach: number; plan: Plan; key: string } | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const { size } = lane;
  const on = lane.blocks.filter((block) => block.kind === 'load').reduce((sum, block) => sum + block.pallets, 0);
  const at = Math.min(lane.reach, horizon);

  const end = () => {
    drag.current = null;
    setStop(null);
  };
  return (
    <button
      type="button"
      role="slider"
      className="handle"
      style={{ left: percent(at, horizon) }}
      aria-label={`How long size ${size.id} lasts`}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.ceil(horizon)}
      aria-valuenow={Math.round(at)}
      aria-valuetext={`${palletCount(on)} on this ${plan.vehicle.kind}. ${lasts(plan, size.id)}.`}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') onLoad(size.id);
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') onUnload(size.id);
        else return;
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        const track = event.currentTarget.parentElement;
        if (event.button !== 0 || !track) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          x: event.clientX,
          perDay: track.clientWidth / horizon,
          reach: at,
          plan,
          key: `pull-${event.timeStamp}`,
        };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const { x, perDay, reach, plan: start, key } = drag.current;
        const result = pullRow(start, size.id, reach + (event.clientX - x) / perDay);
        onAct({ plan: result.plan, text: result.text }, key);
        setStop(result.refused ?? null);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="grip" />
      {stop && <span className="stop">{stop}</span>}
    </button>
  );
}

/* ---------- Words next to a row ---------- */

export function statusOf(plan: Plan, view: View, lane: Lane): { tone: 'short' | 'old' | 'good' | 'told'; text: string } {
  const needed = lane.ghosts.reduce((sum, ghost) => sum + ghost.pallets, 0);
  if (lane.idle) return { tone: 'told', text: 'no sales' };
  if (lane.early.length > 0 && !lane.told.early) {
    return { tone: 'short', text: `out ${dayLabel(plan.today, lastDayOf(lane.early[0].start))}` };
  }
  if (lane.late.length > 0 && !lane.told.late) return { tone: 'short', text: `needs ${palletCount(needed)}` };
  if (lane.oldCases > 0) return { tone: 'old', text: `${Math.round(lane.oldCases)} too old` };
  if (!lane.covered || lane.told.early || lane.told.late) return { tone: 'told', text: 'customers know' };
  const until = Number.isFinite(lane.reach) ? `until ${dayLabel(plan.today, lastDayOf(lane.reach))}` : 'no sales';
  return { tone: lane.reach >= view.needDay - 1e-6 || lane.covered ? 'good' : 'short', text: until };
}

function Status({ plan, view, lane }: { plan: Plan; view: View; lane: Lane }) {
  const { tone, text } = statusOf(plan, view, lane);
  return (
    <span className={`status is-${tone}`}>
      {tone === 'good' ? <CheckIcon /> : <i />}
      {text}
    </span>
  );
}

/** What is under the pointer. */
function Tip({ plan, lane, day, y, horizon }: { plan: Plan; lane: Lane; day: number; y: number; horizon: number }) {
  const { size } = lane;
  const date = (n: number) => dayLabel(plan.today, n);
  const block = lane.blocks.find((b) => b.start <= day && b.end > day);
  const lines: string[] = [];
  if (block) {
    const amount = `${palletsText(block.pallets)} ${plural(block.pallets, 'pallet')}, ${unitsOf(plan, block.size, Math.round(block.cases))}`;
    const where = {
      store: `${amount} in store`,
      coming: `${amount} on the way`,
      load: `${amount} from ${plan.growers.find((g) => g.id === block.grower)?.name}`,
      swap: `Sold as ${block.size}: ${unitsOf(plan, block.size, Math.round(block.cases))}`,
    };
    lines.push(where[block.kind]);
    const from = date(Math.floor(block.start + 1e-6));
    const to = Number.isFinite(block.end) ? date(lastDayOf(block.end)) : 'never';
    lines.push(from === to ? `Sold on ${from}` : `Sold ${from} to ${to}`);
    if (block.oldCases > 0) lines.push(`${unitsOf(plan, size.id, Math.round(block.oldCases))} too old after ${date(lastDayOf(block.oldFrom ?? 0))}`);
  } else if (day < plan.landDay && lane.early.length > 0) {
    lines.push('Nothing to sell', `This ${plan.vehicle.kind} lands too late for these days`);
  } else if (lane.late.some((gap) => gap.start <= day && gap.end > day)) {
    lines.push('Nothing to sell yet', 'Tap a dashed pallet to load it');
  } else {
    lines.push('No fruit planned here');
  }
  return (
    <span className={`tip${day / horizon > 0.62 ? ' is-left' : ''}`} style={{ left: percent(day, horizon), top: y }}>
      <b>
        Size {size.id}, {date(Math.floor(day))}
      </b>
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
}
