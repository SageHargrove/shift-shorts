/** The icons on the buttons. Solid ones are players' signs, the rest are lines. */
const SOLID = {
  play: 'M8 5.2v13.6L19 12Z',
  pause: 'M7 5h3.6v14H7ZM13.4 5H17v14h-3.6Z',
  previous: 'M6 5.5h2.3v13H6ZM19 5.5v13L9.6 12Z',
  next: 'M15.7 5.5H18v13h-2.3ZM5 5.5v13l9.4-6.5Z',
  sound: 'M3 8v8h4l6 5V3L7 8H3Zm13.5 4a4.5 4.5 0 0 0-2-3.7v7.4a4.5 4.5 0 0 0 2-3.7Z',
  silent: 'M3 8v8h4l6 5V3L7 8H3Zm12.2 1.6 1.4-1.4 2 2 2-2L22 9.6l-2 2 2 2-1.4 1.4-2-2-2 2-1.4-1.4 2-2Z',
  big: 'M4 10V4h6v2H6v4H4Zm10-6h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4Z',
  small: 'M8 4h2v6H4V8h4V4Zm6 0h2v4h4v2h-6V4ZM4 14h6v6H8v-4H4v-2Zm10 0h6v2h-4v4h-2v-6Z',
}
const LINES = {
  back: 'M14.5 5.5 8 12l6.5 6.5',
  add: 'M12 5v14M5 12h14',
  save: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  split: 'M12 4v16M8 8.5 4.5 12 8 15.5M16 8.5l3.5 3.5-3.5 3.5',
  merge: 'M12 4v16M3 12h5.5M6 9.2 8.8 12 6 14.8M21 12h-5.5M18 9.2 15.2 12l2.8 2.8',
  undo: 'M9 14 4.5 9.5 9 5M5 9.5h9a5 5 0 0 1 0 10h-3',
  remove: 'M5 7h14M9.5 7V4.5h5V7M7 7l.9 12.5h8.2L17 7',
  link: 'M10 14.5 14.5 10M11 7.2l1.9-1.9a4 4 0 0 1 5.7 5.7l-1.9 1.9M13 16.8l-1.9 1.9a4 4 0 0 1-5.7-5.7l1.9-1.9',
}
export type IconName = keyof typeof SOLID | keyof typeof LINES

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon">
    {name in SOLID ? (
      <path d={SOLID[name as keyof typeof SOLID]} fill="currentColor" />
    ) : (
      <path d={LINES[name as keyof typeof LINES]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
)
