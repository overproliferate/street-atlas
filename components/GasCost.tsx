"use client";

import { formatGasGlance } from "@/lib/fuel";

export default function GasCost({
  costUsd,
  testId,
}: {
  costUsd: number | null;
  testId?: string;
}) {
  return (
    <span className={costUsd == null ? "gas-cost muted" : "gas-cost"} data-testid={testId ?? "gas-cost"}>
      {formatGasGlance(costUsd)}
    </span>
  );
}
