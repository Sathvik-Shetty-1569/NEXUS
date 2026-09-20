"use client";

// Original, simplified illustration in Anteroom's own amber office palette --
// not a reproduction of any reference image, just the same motifs (warm
// wall, blinds, ticking clock, potted plants, wood floor) rebuilt as
// lightweight inline SVG so it stays crisp and cheap to render.

function ClockIcon() {
  return (
    <svg viewBox="0 0 100 100" className="office-clock" aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="#F4ECD8" stroke="#2B2118" strokeWidth="5" />
      {Array.from({ length: 12 }).map((_, i) => {
        const angle = (i * 30 * Math.PI) / 180;
        const x1 = 50 + 38 * Math.sin(angle);
        const y1 = 50 - 38 * Math.cos(angle);
        const x2 = 50 + 33 * Math.sin(angle);
        const y2 = 50 - 33 * Math.cos(angle);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2B2118" strokeWidth="2.5" />;
      })}
      <g className="office-clock-hands" style={{ transformOrigin: "50px 50px" }}>
        <line x1="50" y1="50" x2="50" y2="26" stroke="#2B2118" strokeWidth="4" strokeLinecap="round" />
        <line x1="50" y1="50" x2="68" y2="50" stroke="#2B2118" strokeWidth="3" strokeLinecap="round" />
      </g>
      <circle cx="50" cy="50" r="3.5" fill="#C4552A" />
    </svg>
  );
}

function WindowIcon() {
  return (
    <svg viewBox="0 0 160 130" className="office-window" aria-hidden="true">
      <rect x="4" y="4" width="152" height="122" rx="4" fill="#1C2233" />
      <rect x="14" y="14" width="132" height="102" fill="#8FCBEA" />
      <path d="M14 100 L50 70 L78 92 L110 55 L146 82 V116 H14 Z" fill="#3F7D4A" opacity="0.85" />
      <circle cx="120" cy="34" r="12" fill="#F4ECD8" opacity="0.9" />
      {Array.from({ length: 6 }).map((_, i) => (
        <rect key={i} x="14" y={18 + i * 16} width="132" height="6" fill="#1C2233" opacity="0.55" />
      ))}
    </svg>
  );
}

function PlantIcon() {
  return (
    <svg viewBox="0 0 90 120" className="office-plant" aria-hidden="true">
      <path d="M45 118 C20 100 18 70 45 60 C72 70 70 100 45 118 Z" fill="#C97F1E" />
      <path
        d="M45 65 C30 55 20 30 30 8 C34 28 40 42 45 65 Z"
        fill="#3F7D4A"
      />
      <path
        d="M45 65 C60 55 70 30 60 8 C56 28 50 42 45 65 Z"
        fill="#4C9457"
      />
      <path d="M45 65 C46 40 44 18 45 4 C50 20 50 44 45 65 Z" fill="#3F7D4A" />
    </svg>
  );
}

function ValuesPlaque() {
  return (
    <div className="office-plaque">
      <div className="office-plaque-title">Our Values</div>
      <div className="office-plaque-row">Respect · Integrity</div>
      <div className="office-plaque-row">Excellence · Teamwork</div>
    </div>
  );
}

export default function OfficeBackdrop() {
  return (
    <div className="office-backdrop" aria-hidden="true">
      <div className="office-wall">
        <ValuesPlaque />
        <ClockIcon />
        <WindowIcon />
      </div>
      <div className="office-floor" />
      <PlantIcon />
      <div className="office-plant-right">
        <PlantIcon />
      </div>
    </div>
  );
}
