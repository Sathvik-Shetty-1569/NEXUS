import { PRODUCT_NAME } from "@/lib/brand";

interface WordmarkProps {
  variant: "ledger" | "office";
}

export default function Wordmark({ variant }: WordmarkProps) {
  if (variant === "office") {
    return (
      <div className="office-wordmark">
        {PRODUCT_NAME}
        <span className="office-mark" />
      </div>
    );
  }

  return (
    <div className="wordmark">
      {PRODUCT_NAME}
      <span className="mark" />
    </div>
  );
}
