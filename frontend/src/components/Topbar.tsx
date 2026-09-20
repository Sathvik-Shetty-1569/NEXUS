import Wordmark from "./Wordmark";

interface TopbarProps {
  meta: string;
}

export default function Topbar({ meta }: TopbarProps) {
  return (
    <div className="topbar">
      <div className="topbar-row">
        <Wordmark variant="ledger" />
        <div style={{ textAlign: "right" }}>
          <div className="topbar-meta">{meta}</div>
        </div>
      </div>
    </div>
  );
}
