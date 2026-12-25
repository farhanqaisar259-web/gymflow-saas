import { useEffect, useMemo } from "react";

export default function Celebration({ onComplete }) {
  const pieces = useMemo(() => Array.from({ length: 36 }, (_, index) => ({
    id: index, left: (index * 37) % 100, delay: (index % 9) * 45, duration: 850 + (index % 6) * 90,
    color: ["var(--primary)", "var(--accent)", "var(--success)", "#f59e0b"][index % 4],
  })), []);
  useEffect(() => { const timer = setTimeout(onComplete, 1800); return () => clearTimeout(timer); }, [onComplete]);
  return <div aria-hidden="true" className="celebration">{pieces.map(piece => <i key={piece.id} style={{ "--left": `${piece.left}%`, "--delay": `${piece.delay}ms`, "--duration": `${piece.duration}ms`, "--confetti": piece.color }} />)}</div>;
}
