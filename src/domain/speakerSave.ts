import type { Speaker } from "./sound";

/** Room saves go out at most this often while a value keeps changing. */
export const ROOM_SAVE_INTERVAL_MS = 100;
/** The editor's own name and sound win over broadcasts for this long after its last change was sent. */
export const ECHO_WINDOW_MS = 2000;

/**
 * Sends speaker edits as a throttle: the first change at once, then the latest value once per interval, ending
 * with the final one. It also keeps the server's older copies from undoing what is being edited here.
 */
export class SpeakerSaves {
  /** Speakers inside an interval, with the value still to be sent. */
  private open = new Map<string, { next: Speaker | null; timer: ReturnType<typeof setTimeout> }>();
  private sentAt = new Map<string, number>();

  constructor(
    private send: (speaker: Speaker) => void,
    private interval: () => number,
    private now: () => number = Date.now,
  ) {}

  push(speaker: Speaker): void {
    const slot = this.open.get(speaker.id);
    if (slot) slot.next = speaker;
    else this.emit(speaker);
  }

  private emit(speaker: Speaker): void {
    this.sentAt.set(speaker.id, this.now());
    const timer = setTimeout(() => {
      const next = this.open.get(speaker.id)?.next;
      this.open.delete(speaker.id);
      if (next) this.emit(next);
    }, this.interval());
    this.open.set(speaker.id, { next: null, timer });
    this.send(speaker);
  }

  /** Drops what is waiting and stops overriding broadcasts: the speaker was removed or someone else took it. */
  forget(id: string): void {
    const slot = this.open.get(id);
    if (slot) clearTimeout(slot.timer);
    this.open.delete(id);
    this.sentAt.delete(id);
  }

  clear(): void {
    for (const id of [...this.sentAt.keys()]) this.forget(id);
  }

  /** A broadcast list with this editor's newer name and sound put back over its own stale echoes. */
  keepLocal(incoming: Speaker[], local: readonly Speaker[]): Speaker[] {
    return incoming.map((speaker) => {
      const sentAt = this.sentAt.get(speaker.id);
      if (sentAt === undefined || (!this.open.has(speaker.id) && this.now() - sentAt >= ECHO_WINDOW_MS)) return speaker;
      const mine = local.find((item) => item.id === speaker.id);
      return mine ? { ...speaker, name: mine.name, sound: mine.sound } : speaker;
    });
  }
}
