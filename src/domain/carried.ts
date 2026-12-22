/**
 * The sound state of the speaker a character handles, as the scene draws it: how loud its own sound is, how brightly
 * a campfire lights, how fast a heart beats and whether it is silenced by a player block.
 */
import { baseLevel, loudnessOf, soundTempo, type Speaker } from "./sound";

export interface HeldSound {
  /** The speaker's id. */
  id: string;
  /** Volume (0 to 1) of the speaker's own noise or recording; a nature object moves by it. */
  level: number;
  /** Volume (0 to 1) of the loudest part, which sets the light of a campfire. */
  loudness: number;
  /** Heartbeat tempo (BPM). */
  tempo?: number;
  /** Its owner is blocked: it is drawn in grayscale and gives no light. */
  muted: boolean;
}

export function heldSoundOf(speaker: Speaker | undefined, blockedOwnerKeys: readonly string[]): HeldSound | undefined {
  if (!speaker) return undefined;
  return {
    id: speaker.id,
    level: baseLevel(speaker.sound),
    loudness: loudnessOf(speaker.sound),
    tempo: soundTempo(speaker.sound),
    muted: !!speaker.ownerKey && blockedOwnerKeys.includes(speaker.ownerKey),
  };
}

/**
 * The drawing state of the object in an actor's hands. An action keeps the sound it started with, because the speaker
 * is not (or no longer) held while it is put down or thrown away; outside an action the speaker held now decides.
 */
export function carriedState(action: { sound?: HeldSound } | undefined, held: HeldSound | undefined) {
  const sound = action?.sound ?? held;
  return {
    carryingLevel: sound?.level,
    carryingLoudness: sound && (sound.muted ? 0 : sound.loudness),
    carryingTempo: sound?.tempo,
    grayscaleProp: !!sound?.muted,
  };
}

/**
 * Speakers that other players are putting down right now. The one in their hands stands for them, so they are not
 * drawn on the ground until the action ends.
 */
export function speakerIdsBeingPutDown(
  actions: Readonly<Record<string, { name: string; sound?: HeldSound } | undefined>>,
  players: Readonly<Record<string, unknown>>,
): string[] {
  return Object.entries(actions).flatMap(([playerId, action]) =>
    action?.name === "putDown" && action.sound && players[playerId] ? [action.sound.id] : []);
}
