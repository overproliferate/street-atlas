import { haversineMeters } from "./geo";
import type { RouteStep } from "@/components/SidebarPanels";

export const VOICE_STORAGE_KEY = "street-atlas.voice.v1";

export function loadVoiceEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return window.sessionStorage.getItem(VOICE_STORAGE_KEY) !== "off";
}

export function saveVoiceEnabled(enabled: boolean): void {
  window.sessionStorage.setItem(VOICE_STORAGE_KEY, enabled ? "on" : "off");
}

export function speakInstruction(text: string): void {
  if (typeof window === "undefined" || !window.speechSynthesis || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.trim());
  utterance.rate = 1;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
}

export function announceDistanceMeters(mode: "driving" | "walking"): number {
  return mode === "walking" ? 25 : 80;
}

export function nextSpokenStepIndex(
  steps: RouteStep[],
  fix: { lat: number; lng: number } | null,
  currentIndex: number,
  mode: "driving" | "walking",
): number {
  if (!fix || steps.length === 0) return currentIndex;
  const threshold = announceDistanceMeters(mode);
  for (let index = Math.max(0, currentIndex); index < steps.length; index += 1) {
    const step = steps[index];
    if (step.lat == null || step.lng == null) continue;
    const meters = haversineMeters(fix, { lat: step.lat, lng: step.lng });
    if (meters <= threshold) return Math.min(index + 1, steps.length - 1);
  }
  return currentIndex;
}

export async function requestScreenWakeLock(): Promise<WakeLockSentinel | null> {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return null;
  try {
    return await navigator.wakeLock.request("screen");
  } catch {
    return null;
  }
}
