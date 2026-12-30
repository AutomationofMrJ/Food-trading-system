import type { ReactNode } from 'react';
import type { Advice, Step, Topic } from '../engine/coach';
import type { Goals } from '../engine/planner';
import { KiwiDial } from './kiwi';

const GOALS: { topic: Topic; name: string; unit: string }[] = [
  { topic: 'covered', name: 'Covered', unit: 'sizes' },
  { topic: 'full', name: 'Full', unit: 'spots' },
  { topic: 'fresh', name: 'Fresh', unit: 'sizes' },
];

/** The whole job in three slices. Tap one to hear what it still needs. */
export function GoalDials(props: { goals: Goals; topic: Topic | null; onTopic: (topic: Topic | null) => void }) {
  const { goals, topic, onTopic } = props;
  return (
    <div className="goals" role="group" aria-label="Goals">
      {GOALS.map((goal) => {
        const { done, of, ok } = goals[goal.topic];
        return (
          <button
            key={goal.topic}
            type="button"
            className="goal"
            aria-pressed={topic === goal.topic}
            onClick={() => onTopic(topic === goal.topic ? null : goal.topic)}
          >
            <KiwiDial part={ok ? 1 : of > 0 ? done / of : 0} done={ok} />
            <b>{goal.name}</b>
            <span>
              {of > 0 ? (
                <>
                  {done} of {of} <i className="wide-only">{goal.unit}</i>
                </>
              ) : (
                'no sales yet'
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** One sentence about what matters most now, and buttons to do it. */
export function Coach({ advice, onStep, children }: { advice: Advice; onStep: (step: Step) => void; children?: ReactNode }) {
  return (
    <div className="coach">
      <div aria-live="polite">
        <p className="say">{advice.text}</p>
        <p className="why">{advice.detail}</p>
      </div>
      <div className="steps">
        {advice.steps.map(({ label, step }, i) => (
          <button key={label} type="button" className={`button${i === 0 ? ' is-main' : ''}`} onClick={() => onStep(step)}>
            {label}
          </button>
        ))}
        {children}
      </div>
    </div>
  );
}
