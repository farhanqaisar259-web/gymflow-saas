import { useEffect, useState } from "react";

const PHASES = [
  { key: "focus", caption: "Warming up…", browOffset: 0, mouth: "M26 24 Q32 27 38 24", sweat: false },
  { key: "strain", caption: "Pushing hard…", browOffset: 2, mouth: "M27 25 L37 25", sweat: true },
  { key: "pump", caption: "Max pump!", browOffset: -1, mouth: "M25 23 Q32 29 39 23", sweat: true },
];

function GymCurlLoader({ size = "lg", showCaption = false }) {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % PHASES.length);
    }, 1100);
    return () => clearInterval(id);
  }, []);

  const phase = PHASES[phaseIdx];
  const dim = size === "sm" ? 28 : 76;

  return (
    <div className={`gf-curl-loader gf-curl-loader--${size}`}>
      <svg
        width={dim}
        height={dim}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="gf-curl-svg"
      >
        <defs>
          <linearGradient id="gfBodyGrad" x1="16" y1="28" x2="48" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
          <linearGradient id="gfPlateGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
        </defs>

        {/* Subtle aura ring */}
        <circle cx="32" cy="34" r="27" className="gf-curl-aura" />

        {/* Torso / Gym Tank */}
        <path
          d="M21 56 L23 36 C23 32 27 30 32 30 C37 30 41 32 41 36 L43 56 Z"
          fill="url(#gfBodyGrad)"
        />
        {/* Neck */}
        <rect x="29" y="26" width="6" height="6" rx="2" fill="#f5c6a5" />

        {/* Head */}
        <circle cx="32" cy="19" r="10.5" fill="#fbd3b6" stroke="#e2a884" strokeWidth="1" />
        {/* Hair / Headband */}
        <path d="M22 16 C23 9.5 41 9.5 42 16 C38 13.5 26 13.5 22 16 Z" fill="#1e293b" />
        <rect x="21.5" y="13.5" width="21" height="3" rx="1.5" fill="#4f46e5" />

        {/* Dynamic Eyebrows */}
        <line
          x1="25.5"
          y1={18 + phase.browOffset * 0.5}
          x2="29.5"
          y2={18.5 + phase.browOffset}
          stroke="#1e293b"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="38.5"
          y1={18 + phase.browOffset * 0.5}
          x2="34.5"
          y2={18.5 + phase.browOffset}
          stroke="#1e293b"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Eyes */}
        <circle cx="27.5" cy="20.5" r="1.3" fill="#0f172a" />
        <circle cx="36.5" cy="20.5" r="1.3" fill="#0f172a" />

        {/* Dynamic Mouth / Expression */}
        <path
          d={phase.mouth}
          stroke="#0f172a"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill={phase.key === "pump" ? "#ef4444" : "none"}
          fillOpacity={phase.key === "pump" ? 0.25 : 0}
        />

        {/* Sweat drop on strain/pump */}
        {phase.sweat && (
          <path
            d="M44 13 C44 13 46.5 16.2 46.5 17.5 C46.5 18.8 45.4 19.8 44 19.8 C42.6 19.8 41.5 18.8 41.5 17.5 C41.5 16.2 44 13 44 13 Z"
            fill="#38bdf8"
            className="gf-curl-sweat"
          />
        )}

        {/* Left resting arm */}
        <path d="M22 35 L17 48" stroke="#f5c6a5" strokeWidth="4.2" strokeLinecap="round" />

        {/* Right upper arm */}
        <path d="M41 35 L44 45" stroke="#f5c6a5" strokeWidth="4.5" strokeLinecap="round" />

        {/* Animated Forearm + Dumbbell pivoting at elbow (44, 45) */}
        <g className="gf-curl-arm">
          <path d="M44 45 L53 45" stroke="#fbd3b6" strokeWidth="4.2" strokeLinecap="round" />
          {/* Dumbbell bar */}
          <line x1="51" y1="39" x2="55" y2="51" stroke="#94a3b8" strokeWidth="2.2" strokeLinecap="round" />
          {/* Dumbbell plates */}
          <rect x="48.5" y="36.5" width="5" height="3.8" rx="1.2" fill="url(#gfPlateGrad)" />
          <rect x="52.5" y="49.5" width="5" height="3.8" rx="1.2" fill="url(#gfPlateGrad)" />
        </g>
      </svg>
      {showCaption && <span className="gf-curl-caption">{phase.caption}</span>}
    </div>
  );
}

export default GymCurlLoader;
