import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dayLabel, toIso } from '../engine/calendar';
import { type Step, type Topic, advise } from '../engine/coach';
import { createDemo } from '../engine/demo';
import { derive } from '../engine/derive';
import { goalsOf } from '../engine/planner';
import { LEVELS } from '../engine/practice';
import { order } from '../engine/time';
import type { GrowerId, Plan, SizeId } from '../engine/types';
import {
  type Outcome,
  chooseVehicle,
  follow,
  loadOne,
  toggleGrower,
  toggleWhatIf,
  unloadOne,
  whatIfsOf,
} from '../state/actions';
import { openPlan, savePlan, saveSolvedLevels, solvedLevels } from '../state/storage';
import { type Change, usePlanner } from '../state/usePlanner';
import { Growers } from './Growers';
import { Coach, GoalDials } from './Header';
import { RedoIcon, UndoIcon } from './icons';
import { KiwiSymbol } from './kiwi';
import { Lanes } from './Lanes';
import { Numbers } from './Numbers';
import { OrderSheet } from './OrderSheet';
import { PalletPanel } from './PalletPanel';
import { LevelPicker, PracticeCoach } from './Practice';
import { SizePanel } from './SizePanel';
import { type Note, Toast } from './Toast';
import { Tour } from './Tour';
import { Truck } from './Truck';

type Card = { size: SizeId } | { pallet: string };

export function App() {
  const [opened] = useState(openPlan);
  const real = usePlanner(() => opened.plan);
  const practice = usePlanner(() => LEVELS[0].create(opened.plan.today));
  const [level, setLevel] = useState<number | null>(null);
  const [solved, setSolved] = useState(solvedLevels);
  const planner = level === null ? real : practice;
  const { plan, view, change, act, undo, redo } = planner;

  const [face, setFace] = useState<'picture' | 'numbers'>('picture');
  const [topic, setTopic] = useState<Topic | null>(null);
  const [hint, setHint] = useState(false);
  const [card, setCard] = useState<Card | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [touring, setTouring] = useState(false);
  const [hot, setHot] = useState<SizeId | null>(null);
  const [ahead, setAhead] = useState<Plan | null>(null);
  const [note, setNote] = useState<Note | null>(opened.notice ? { n: 0, text: opened.notice, undo: false } : null);

  const goals = useMemo(() => goalsOf(plan, view), [plan, view]);
  const advice = useMemo(() => advise(plan, topic ?? undefined, view), [plan, topic, view]);
  const preview = useMemo(() => ahead && derive(ahead), [ahead]);
  const isSolved = level !== null && goals.met === 3;

  useEffect(() => savePlan(real.plan), [real.plan]);
  useEffect(() => setAhead(null), [plan]);
  // Say each change once. Coming back from practice must not repeat the last one.
  const said = useRef(new WeakSet<Change>());
  useEffect(() => {
    if (!change || said.current.has(change)) return;
    said.current.add(change);
    setNote({ n: change.n, text: change.text, undo: !['Undone.', 'Done again.'].includes(change.text) });
  }, [change]);
  useEffect(() => {
    if (level === null || !isSolved) return;
    setSolved((ids) => (ids.includes(LEVELS[level].id) ? ids : [...ids, LEVELS[level].id]));
  }, [level, isSolved]);
  useEffect(() => saveSolvedLevels(solved), [solved]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement && event.target.type !== 'range';
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || typing) return;
      event.preventDefault();
      (event.shiftKey ? redo : undo)();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const run = useCallback(
    (outcome: Outcome, key?: string) => {
      if ('refused' in outcome) setNote({ n: performance.now(), text: outcome.refused, undo: false });
      else act(outcome.plan, outcome.text, key);
    },
    [act],
  );

  const openNumbers = () => {
    setCard(null);
    setFace('numbers');
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-cell="0-0"]')?.focus());
  };
  const onStep = (step: Step) => {
    setTopic(null);
    if (step.do === 'order') setOrdering(true);
    else if (step.do === 'numbers') openNumbers();
    else run(follow(plan, step));
  };
  const onPreview = (load: { size: SizeId; grower: GrowerId } | null) => {
    const outcome = load && loadOne(plan, load.size, load.grower);
    setAhead(outcome && 'plan' in outcome ? outcome.plan : null);
  };
  const clear = () => {
    setCard(null);
    setTopic(null);
    setHint(false);
    setNote(null);
  };
  const startLevel = (next: number) => {
    practice.open(LEVELS[next].create(toIso(new Date())));
    setLevel(next);
    setFace('picture');
    clear();
  };
  const stopPractice = () => {
    setLevel(null);
    clear();
  };
  const onOrdered = () => {
    const next = order(plan);
    setOrdering(false);
    run({
      plan: next,
      text: `Ordered. Now you plan the truck that lands ${dayLabel(next.today, next.landDay)}. Check what your growers have ready for it.`,
    });
  };

  const openPallet = card && 'pallet' in card ? plan.pallets.find((pallet) => pallet.id === card.pallet) : undefined;
  const openSize = card && 'size' in card ? plan.sizes.find((size) => size.id === card.size) : undefined;

  return (
    <div className={`app${level === null ? '' : ' in-practice'}`}>
      <KiwiSymbol />
      <header className="top">
        <div className="bar">
          <h1>{level === null ? 'Kiwi load planner' : 'Practice'}</h1>
          {level === null ? (
            plan.sample && (
              <p className="sample">
                Sample data.{' '}
                <button type="button" className="link" onClick={openNumbers}>
                  Put in your own
                </button>
              </p>
            )
          ) : (
            <LevelPicker level={level} solved={solved} onLevel={startLevel} />
          )}
          <div className="tools">
            {level === null && (
              <>
                <button type="button" className="tool" onClick={() => (setFace('picture'), setCard(null), setTouring(true))}>
                  New here?
                </button>
                <button type="button" className="tool" onClick={() => startLevel(Math.max(0, LEVELS.findIndex((item) => !solved.includes(item.id))))}>
                  Practice
                </button>
                <button type="button" className="tool" onClick={() => setOrdering(true)}>
                  Order
                </button>
              </>
            )}
            <button type="button" className="tool" onClick={undo} disabled={!planner.canUndo} aria-label="Undo">
              <UndoIcon />
            </button>
            <button type="button" className="tool" onClick={redo} disabled={!planner.canRedo} aria-label="Redo">
              <RedoIcon />
            </button>
          </div>
        </div>
        <div className="lead">
          {level === null ? (
            <Coach advice={advice} onStep={onStep} />
          ) : (
            <PracticeCoach
              level={level}
              isSolved={isSolved}
              hint={hint}
              advice={advice}
              onHint={() => setHint(true)}
              onStep={onStep}
              onAgain={() => startLevel(level)}
              onNext={() => startLevel(level + 1)}
              onStop={stopPractice}
            />
          )}
          <GoalDials goals={goals} topic={topic} onTopic={setTopic} />
        </div>
        {level === null && (
          <div className="under">
            <div className="whatifs" role="group" aria-label="What if">
              <span>What if</span>
              {whatIfsOf(plan).map(({ id, label, on }) => (
                <button key={id} type="button" className="chip" aria-pressed={on} onClick={() => run(toggleWhatIf(plan, id))}>
                  {label}
                </button>
              ))}
            </div>
            <div className="faces" role="group" aria-label="View">
              <button type="button" aria-pressed={face === 'picture'} onClick={() => setFace('picture')}>
                Picture
              </button>
              <button type="button" aria-pressed={face === 'numbers'} onClick={() => (setCard(null), setFace('numbers'))}>
                Numbers
              </button>
            </div>
          </div>
        )}
      </header>

      {face === 'numbers' && level === null ? (
        <Numbers
          plan={plan}
          view={view}
          onAct={run}
          onSample={() => run({ plan: createDemo(toIso(new Date())), text: 'The sample is back.' })}
        />
      ) : (
        // Practice and the real plan each get their own board, so nothing flies around when you switch.
        <main key={level ?? 'plan'} className="board" style={{ '--sizes': plan.sizes.length } as CSSProperties}>
          <Growers
            plan={plan}
            view={view}
            hot={hot}
            onHot={setHot}
            onLoad={(size, grower) => run(loadOne(plan, size, grower))}
            onPreview={onPreview}
            onToggleGrower={(grower) => run(toggleGrower(plan, grower))}
          />
          <Truck
            plan={plan}
            view={view}
            hot={openSize?.id ?? hot}
            open={openPallet?.id ?? null}
            onHot={setHot}
            onOpenPallet={(id) => setCard({ pallet: id })}
            onVehicle={level === null ? (kind) => run(chooseVehicle(plan, kind)) : null}
          />
          <Lanes
            plan={plan}
            view={view}
            change={change}
            preview={preview}
            hot={openSize?.id ?? hot}
            advised={level === null || hint ? advice.sizes : []}
            tone={advice.topic === 'full' ? 'nice' : 'needed'}
            fixed={level !== null}
            onHot={setHot}
            onAct={run}
            onLoad={(size) => run(loadOne(plan, size))}
            onUnload={(size) => run(unloadOne(plan, size))}
            onOpenSize={(size) => setCard({ size })}
          />
          {openSize && (
            <SizePanel key={openSize.id} plan={plan} view={view} size={openSize} fixed={level !== null} onAct={run} onClose={() => setCard(null)} />
          )}
          {openPallet && <PalletPanel key={openPallet.id} plan={plan} view={view} pallet={openPallet} onAct={run} onClose={() => setCard(null)} />}
        </main>
      )}

      {ordering && <OrderSheet plan={plan} goals={goals} onOrdered={onOrdered} onClose={() => setOrdering(false)} />}
      {touring && <Tour onClose={() => setTouring(false)} onPractice={() => (setTouring(false), startLevel(0))} />}
      <Toast note={note} onUndo={undo} onGone={useCallback(() => setNote(null), [])} />
    </div>
  );
}
