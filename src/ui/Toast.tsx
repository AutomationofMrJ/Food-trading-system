import { useEffect } from 'react';

export interface Note {
  n: number;
  text: string;
  undo: boolean;
}

/** Says what just happened, with a way back. */
export function Toast({ note, onUndo, onGone }: { note: Note | null; onUndo: () => void; onGone: () => void }) {
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(onGone, 3000 + note.text.length * 55);
    return () => clearTimeout(timer);
  }, [note, onGone]);
  return (
    <div className="toast-place" role="status">
      {note && (
        <div key={note.n} className="toast">
          {note.text}
          {note.undo && (
            <button type="button" onClick={onUndo}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
