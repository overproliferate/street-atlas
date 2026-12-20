"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";

export type SheetSnap = "peek" | "half" | "full";

export function SheetHandle({
  snap,
  onSnap,
  onClose,
  label,
}: {
  snap: SheetSnap;
  onSnap: (snap: SheetSnap) => void;
  onClose?: () => void;
  label: string;
}) {
  const start = useRef<{ y: number; snap: SheetSnap } | null>(null);

  function cycle() {
    onSnap(snap === "peek" ? "half" : snap === "half" ? "full" : "half");
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    start.current = { y: event.clientY, snap };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const origin = start.current;
    start.current = null;
    if (!origin) return;
    const delta = event.clientY - origin.y;
    if (delta > 72) {
      if (origin.snap === "full") onSnap("half");
      else if (origin.snap === "half") onSnap("peek");
      else onClose?.();
      return;
    }
    if (delta < -72) {
      onSnap(origin.snap === "peek" ? "half" : "full");
      return;
    }
    if (Math.abs(delta) < 8) cycle();
  }

  return (
    <button
      type="button"
      className="sheet-handle"
      data-testid="sheet-handle"
      aria-label={`${label}. Drag to resize.`}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <span />
    </button>
  );
}

export function sheetClass(snap: SheetSnap): string {
  return `sheet-${snap}`;
}

export function SheetBody({ children }: { children: ReactNode }) {
  return <div className="sheet-body">{children}</div>;
}
