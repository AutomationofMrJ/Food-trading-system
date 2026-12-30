import { type ReactNode, useEffect, useRef, useState } from 'react';
import { dayLabel } from '../engine/calendar';
import { count } from '../engine/coach';
import { type GrowerOrder, orderText, ordersOf } from '../engine/order';
import type { Goals } from '../engine/planner';
import type { Plan } from '../engine/types';
import { CheckIcon, CloseIcon } from './icons';

/** A window on top of everything, closed with Escape or a click outside. */
export function Sheet({ name, title, onClose, children }: { name: string; title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={name}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => event.target === dialog.current && onClose()}
    >
      <div className="sheet-body">
        <div className="panel-head">
          <h2 className="panel-title">{title}</h2>
          <button type="button" className="tool" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** One message per grower, ready to send. */
export function OrderSheet({ plan, goals, onOrdered, onClose }: { plan: Plan; goals: Goals; onOrdered: () => void; onClose: () => void }) {
  const orders = ordersOf(plan);
  const open = [
    !goals.covered.ok && `${count(goals.covered.of - goals.covered.done, 'size')} not covered`,
    !goals.full.ok && 'the truck is not full',
    !goals.fresh.ok && 'some fruit gets too old',
  ].filter((text): text is string => !!text);

  return (
    <Sheet name="Order" title={orders.length > 0 ? 'Send this to your growers' : 'Nothing on the truck yet'} onClose={onClose}>
      {orders.length === 0 ? (
        <p className="soft">Load a pallet first. Then the message for each grower is ready here.</p>
      ) : (
        <>
          {open.length > 0 && <p className="is-short">Still open: {open.join(', ')}. You can order anyway.</p>}
          <div className="orders">
            {orders.map((order) => (
              <Message key={order.grower.id} plan={plan} order={order} />
            ))}
          </div>
          <div className="sheet-foot">
            <p className="soft">
              Ordered? Then this truck joins the ones on their way, and you plan the next, landing {dayLabel(plan.today, plan.nextDay)}.
            </p>
            <button type="button" className="button is-main" onClick={onOrdered}>
              Mark as ordered
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function Message({ plan, order }: { plan: Plan; order: GrowerOrder }) {
  const [copied, setCopied] = useState<'yes' | 'by-hand' | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = orderText(plan, order);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('yes');
    } catch {
      // No access to the clipboard: select the text, so it takes one key press.
      field.current?.focus();
      field.current?.select();
      setCopied('by-hand');
    }
  };
  return (
    <section className="order">
      <h3>
        {order.grower.name}, {order.grower.place}
      </h3>
      <p className="soft">
        {count(order.pallets.length, 'pallet')}, {order.cases} cases, {(order.kgNet / 1000).toFixed(1)} t of fruit
      </p>
      <textarea ref={field} readOnly value={text} rows={text.split('\n').length + order.mixed.length} aria-label={`Message for ${order.grower.name}`} />
      <button type="button" className="button" onClick={copy}>
        {copied === 'yes' && <CheckIcon />}
        {copied === 'yes' ? 'Copied' : copied === 'by-hand' ? 'Selected, now press copy' : 'Copy message'}
      </button>
    </section>
  );
}
