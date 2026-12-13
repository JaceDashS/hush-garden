/** The fixed icons sent as short-lived character overlays. */
export const EMOTE_ICONS = {
  joy: "😊",
  sweat: "💦",
  surprise: "😮",
  sad: "😢",
  heart: "❤️",
} as const;

export type Emote = keyof typeof EMOTE_ICONS;
export type ActiveEmote = { icon: Emote; shownAt: number };
export const EMOTE_CHOICES = Object.keys(EMOTE_ICONS) as Emote[];
export const EMOTE_DURATION_MS = 2400;
export const EMOTE_COOLDOWN_MS = 650;

/** Accepts a catalog ID only; remote peers cannot provide rendered text or artwork. */
export function readEmote(value: unknown): Emote | null {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EMOTE_ICONS, value) ? value as Emote : null;
}
