import type { ReactNode } from 'react';

function Icon({ children, w = 20, h = 20 }: { children: ReactNode; w?: number; h?: number }) {
  return (
    <svg className="icon" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {children}
    </svg>
  );
}

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const UndoIcon = () => (
  <Icon>
    <path {...line} d="M7 4L3.5 7.5 7 11M4 7.5h7.5a4.5 4.5 0 010 9H8" />
  </Icon>
);
export const RedoIcon = () => (
  <Icon>
    <path {...line} d="M13 4l3.5 3.5L13 11M16 7.5H8.5a4.5 4.5 0 000 9H12" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path {...line} d="M5 5l10 10M15 5L5 15" />
  </Icon>
);
export const PlayIcon = () => (
  <Icon w={16} h={16}>
    <path fill="currentColor" d="M4 2.6v10.8a.7.7 0 001.06.6l9-5.4a.7.7 0 000-1.2l-9-5.4A.7.7 0 004 2.6z" />
  </Icon>
);
export const StopIcon = () => (
  <Icon w={16} h={16}>
    <rect x="3" y="3" width="10" height="10" rx="1.5" fill="currentColor" />
  </Icon>
);
export const CheckIcon = () => (
  <Icon w={16} h={16}>
    <path {...line} d="M3 8.5l3.2 3.2L13 4.8" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon w={16} h={16}>
    <path {...line} d="M8 3v10M3 8h10" />
  </Icon>
);
/** A truck from the side, driving into the future. */
export const TruckIcon = () => (
  <Icon w={30} h={18}>
    <path
      fill="currentColor"
      d="M1.5 1h16A1.5 1.5 0 0119 2.5V13H9.9a3 3 0 00-5.8 0H1.5A1.5 1.5 0 010 11.5V2.5A1.5 1.5 0 011.5 1zM20.5 4h4.3a2 2 0 011.7.9l2.9 4.4c.2.3.3.7.3 1.1v1.6a1 1 0 01-1 1h-1.3a3 3 0 00-5.8 0h-1.1V4z"
    />
    <circle cx="7" cy="14" r="2.2" fill="currentColor" />
    <circle cx="24.5" cy="14" r="2.2" fill="currentColor" />
  </Icon>
);
