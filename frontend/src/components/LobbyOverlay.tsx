"use client";

import { useEffect, useState } from "react";
import * as api from "@/lib/api";
import type { InterviewSummary } from "@/lib/types";

interface LobbyOverlayProps {
  onViewHistory: () => void;
  onLogout: () => void;
}

const OFFER_VERDICTS = new Set(["hire", "strong hire"]);

export default function LobbyOverlay({ onViewHistory, onLogout }: LobbyOverlayProps) {
  const [interviews, setInterviews] = useState<InterviewSummary[] | null>(null);

  useEffect(() => {
    // Best-effort -- if this fails, the overlay still renders the logout
    // button, it just skips the stat/history button rather than blocking
    // the whole lobby on a failed fetch.
    api.listInterviews().then(setInterviews).catch(() => setInterviews([]));
  }, []);

  const offers = interviews?.filter((i) => i.verdict && OFFER_VERDICTS.has(i.verdict.toLowerCase())).length ?? 0;
  const total = interviews?.length ?? 0;

  return (
    <div className="lobby-overlay">
      <button className="lobby-logout-btn" onClick={onLogout}>
        Logout
      </button>

      {interviews && (
        <button className="lobby-stat-btn" onClick={onViewHistory}>
          {total > 0
            ? `${offers} offer${offers === 1 ? "" : "s"} · ${total} interview${total === 1 ? "" : "s"}`
            : "View your history"}
        </button>
      )}
    </div>
  );
}
