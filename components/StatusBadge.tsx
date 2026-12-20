import type { ItemStatus } from "@/lib/items";

const LABELS: Record<ItemStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  todo: "To-Do",
  done: "Done",
  unchecked: "Unchecked",
};

export default function StatusBadge({ status }: { status: ItemStatus }) {
  return (
    <span className={`status-badge status-${status}`}>
      {status === "passed" ? "✓" : status === "failed" ? "✕" : status === "done" ? "●" : "•"}{" "}
      {LABELS[status]}
    </span>
  );
}

export function markerClass(status: ItemStatus, innerCircle = false): string {
  return `atlas-marker status-${status}${innerCircle ? " inner-circle" : ""}`;
}

export function markerGlyph(status: ItemStatus): string {
  if (status === "passed") return "✓";
  if (status === "failed") return "✕";
  if (status === "done") return "●";
  return "•";
}
