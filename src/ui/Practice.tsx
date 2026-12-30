import type { Advice, Step } from '../engine/coach';
import { LEVELS } from '../engine/practice';
import { KiwiDial } from './kiwi';

/** The six levels as kiwis. A solved one is ripe. */
export function LevelPicker({ level, solved, onLevel }: { level: number; solved: string[]; onLevel: (level: number) => void }) {
  return (
    <div className="levels" role="group" aria-label="Levels">
      {LEVELS.map((item, i) => {
        const done = solved.includes(item.id);
        return (
          <button
            key={item.id}
            type="button"
            className="level"
            aria-current={i === level ? 'step' : undefined}
            aria-label={`Level ${i + 1}: ${item.title}${done ? ', solved' : ''}`}
            onClick={() => onLevel(i)}
          >
            <KiwiDial part={done ? 1 : 0} done={done} />
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}

interface CoachProps {
  level: number;
  isSolved: boolean;
  hint: boolean;
  advice: Advice;
  onHint: () => void;
  onStep: (step: Step) => void;
  onAgain: () => void;
  onNext: () => void;
  onStop: () => void;
}

/** In practice you do the work yourself. A hint says what a good trader would do. */
export function PracticeCoach({ level, isSolved, hint, advice, onHint, onStep, onAgain, onNext, onStop }: CoachProps) {
  const { title, mission, lesson } = LEVELS[level];
  const last = level === LEVELS.length - 1;
  // Steps that would do the whole job for you stay out of practice.
  const steps = advice.steps.filter(({ step }) => !['fill', 'topUp', 'order', 'tell'].includes(step.do));
  return (
    <div className="coach">
      <div aria-live="polite">
        <p className="say">{isSolved ? 'Three full kiwis. Solved!' : `${title}.`}</p>
        <p className="why">{isSolved ? lesson : mission}</p>
        {hint && !isSolved && (
          <p className="hint">
            {advice.text}{' '}
            {advice.steps[0]?.step.do === 'fill' ? 'Tap a dashed pallet to load it, or pull the end of a row.' : advice.detail}
          </p>
        )}
      </div>
      <div className="steps">
        {isSolved ? (
          <button type="button" className="button is-main" onClick={last ? onStop : onNext}>
            {last ? 'Plan a real truck' : 'Next level'}
          </button>
        ) : (
          <>
            {hint &&
              steps.map(({ label, step }) => (
                <button key={label} type="button" className="button is-main" onClick={() => onStep(step)}>
                  {label}
                </button>
              ))}
            {!hint && (
              <button type="button" className="button is-main" onClick={onHint}>
                Give me a hint
              </button>
            )}
          </>
        )}
        <button type="button" className="button" onClick={onAgain}>
          Start over
        </button>
        {!(isSolved && last) && (
          <button type="button" className="button" onClick={onStop}>
            <span>
              Stop<span className="wide-only"> practising</span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
