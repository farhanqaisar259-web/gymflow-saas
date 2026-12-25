const shapes = {
  p: <><circle cx="24" cy="12" r="6" /><path d="M19 19h10l-2 8 5 10H16l5-10Z" /></>,
  r: <><path d="M13 6h6v6h4V6h5v6h4V6h5v13l-6 5 2 13H15l2-13-4-5Z" /><path d="M17 20h14" /></>,
  n: <><path d="m15 37 3-10 11-8-8 1-7 5-5-5 8-13 3-4 3 4c12 0 15 12 13 30Z" /><circle cx="23" cy="13" r="1.5" fill="currentColor" /><path d="m14 20 4-1" /></>,
  b: <><path d="M24 4c-16 12-10 20-4 23l-6 10h20l-6-10c7-4 11-12-4-23Z" /><path d="m25 9-5 9M18 27h12" /></>,
  q: <><path d="m12 15 5 8 7-15 7 15 5-8-5 22H17Z" /><circle cx="10" cy="12" r="3" /><circle cx="24" cy="5" r="3" /><circle cx="38" cy="12" r="3" /><path d="M17 30h14" /></>,
  k: <><path d="M24 2v11M19 6h10M18 25c-12-4-10-16-3-13l9 8 9-8c7-3 9 9-3 13l2 12H16Z" /><path d="M18 29h12" /></>,
};

export default function ChessPiece({ type, color }) {
  return <svg viewBox="0 0 48 48" aria-hidden="true" className={`chess-piece chess-piece--${color}`}>
    <g fill="var(--piece-fill)" stroke="var(--piece-stroke)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      {shapes[type]}<path d="M13 37h22l2 6H11Z" />
    </g>
  </svg>;
}
