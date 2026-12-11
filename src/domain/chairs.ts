import { clampToGarden, type Point } from "./world";

export const MAX_CHAIRS = 24;

export interface Chair extends Point {
  id: string;
  ownerKey?: string;
}

/** Reads chair layouts from local storage and from the room socket. */
export function normalizeChairs(value: unknown): Chair[] {
  const chairs = new Map<string, Chair>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const { id, x, y, ownerKey } = item as Record<string, unknown>;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || chairs.has(id)) continue;
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) continue;
    chairs.set(id, { id, ...clampToGarden({ x, y }), ...(typeof ownerKey === "string" ? { ownerKey } : {}) });
    if (chairs.size === MAX_CHAIRS) break;
  }
  return [...chairs.values()];
}
