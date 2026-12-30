import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { calmMotion } from './tools';

const STOPS = [
  {
    at: '.lanes',
    title: 'One row is one size',
    text: 'One block is one pallet. Its length is how many days it lasts, so a quick seller has short blocks.',
  },
  {
    at: '.safe',
    title: 'End every row in the green',
    text: 'Too short means empty shelves before the next truck. Too long means fruit that gets too old.',
  },
  {
    at: '.growers',
    title: 'Fruit comes from here',
    text: 'Tap a stack and one pallet goes on the truck. Or grab the end of a row and pull it.',
  },
  {
    at: '.road',
    title: 'It lands in your truck',
    text: 'You pay for the whole truck, so fill every spot. Tap a pallet to let two sizes share it.',
  },
  {
    at: '.lead',
    title: 'Fill all three kiwis',
    text: 'Then the truck is ready to order. Not sure what to do? The big line always tells you the next best step.',
  },
];

const PAD = 6;

/** Five stops over the real board. No manual needed after this. */
export function Tour({ onClose, onPractice }: { onClose: () => void; onPractice: () => void }) {
  const [stop, setStop] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const { at, title, text } = STOPS[stop];
  const last = stop === STOPS.length - 1;

  const measure = useCallback(() => setBox(document.querySelector(at)?.getBoundingClientRect() ?? null), [at]);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    document.querySelector(at)?.scrollIntoView({ block: isNarrow() ? 'start' : 'nearest', behavior: calmMotion() ? 'auto' : 'smooth' });
    measure();
    card.current?.focus({ preventScroll: true });
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [at, measure]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' && !last) setStop(stop + 1);
      if (event.key === 'ArrowLeft' && stop > 0) setStop(stop - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stop, last]);

  return (
    <dialog
      ref={dialog}
      className="tour"
      aria-label="Tour"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {box && (
        <div
          className="tour-light"
          style={{ left: box.left - PAD, top: box.top - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
        />
      )}
      <div ref={card} className="tour-card" role="group" aria-label={title} tabIndex={-1} style={box ? place(box) : undefined}>
        <h2>{title}</h2>
        <p>{text}</p>
        <div className={`tour-steps${last ? ' is-last' : ''}`}>
          <span>
            {stop + 1} of {STOPS.length}
          </span>
          {stop > 0 && (
            <button type="button" className="button" onClick={() => setStop(stop - 1)}>
              Back
            </button>
          )}
          {last ? (
            <button type="button" className="button is-main" onClick={onPractice}>
              Try it on a small truck
            </button>
          ) : (
            <button type="button" className="button is-main" onClick={() => setStop(stop + 1)}>
              Next
            </button>
          )}
          <button type="button" className="tour-skip" onClick={onClose}>
            {last ? 'Done' : 'Skip'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Narrow screens keep the card at the bottom. */
const isNarrow = () => window.innerWidth < 720;

const CARD = { width: 340, height: 210 };

/** Next to the spotlight, where there is room. */
function place(box: DOMRect): CSSProperties | undefined {
  const { innerWidth: w, innerHeight: h } = window;
  if (isNarrow()) return undefined;
  const clamp = (value: number, most: number) => Math.max(16, Math.min(most, value));
  const top = clamp(box.top + 24, h - CARD.height - 16);
  if (box.right + CARD.width + 32 < w) return { left: box.right + 20, top };
  if (box.left - CARD.width - 32 > 0) return { left: box.left - CARD.width - 20, top };
  if (box.bottom + CARD.height + 32 < h) return { left: clamp(box.left, w - CARD.width - 16), top: box.bottom + 20 };
  return { left: clamp(box.left - CARD.width / 3, w - CARD.width - 16), top: clamp(box.top - CARD.height / 2, h - CARD.height - 16) };
}
