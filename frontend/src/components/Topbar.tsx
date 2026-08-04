interface TopbarProps {
  meta: string;
}

export default function Topbar({ meta }: TopbarProps) {
  return (
    <div className="topbar">
      <div className="topbar-row">
        <div className="wordmark">
          NEXUS<span className="mark" />
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="topbar-meta">{meta}</div>
        </div>
      </div>
    </div>
  );
}
