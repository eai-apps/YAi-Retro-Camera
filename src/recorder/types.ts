import { Adjust, LensId } from '../engine/effect';

export type RecordingState =
  | 'idle'
  | 'starting'
  | 'recording'
  | 'finalizing'
  | 'paused'
  | 'stopped'
  | 'exporting'
  | 'error';

/** How one shot enters and leaves the film; numbers are understood by the film engine. */
export const cuts = { none: 0, black: 1, flash: 2, burn: 3, slide: 4, glitch: 5 } as const;
export type Cut = keyof typeof cuts;
export const moves = { none: 0, in: 1, out: 2, right: 3, left: 4, rise: 5 } as const;
export type Move = keyof typeof moves;
/** Everything that belongs to the whole film. */
export interface FilmPlan {
  /** Built-in tune id or a private music file. */
  music?: string;
  musicName?: string;
  /** 0..1 */
  musicVolume?: number;
  ownVolume?: number;
  /** Voice recorded over the film. */
  voice?: string;
  title?: string;
  finale?: string;
}
export interface RecordedChunk {
  /** Missing means video. A still keeps its length in durationMs. */
  kind?: 'image';
  trimStartMs?: number;
  /** 0 or missing = up to the end */
  trimEndMs?: number;
  speed?: number;
  enter?: Cut;
  leave?: Cut;
  move?: Move;
  adjust?: Adjust;
  lens?: LensId;
  /** Cinema effect: how much the background melts, 0..1. */
  cine?: number;
  /** Black bars of the wide screen. */
  bars?: boolean;
  /** Already printed picture: joins the film as it is. */
  plain?: boolean;
  noStamp?: boolean;
  /** Words over this piece. */
  label?: string;
  /** Lies in the box but is not part of the film being cut. */
  off?: boolean;
  /** City printed on the recording and, if wanted, its coordinates. */
  place?: string;
  coords?: string;
  /** Name of the holiday or story at the top of this piece. */
  event?: string;
  /** Where the tape counter stood when this piece began, ms. */
  tapeMs?: number;
  /** Moments of knocks on the camera, ms from the start of the source. */
  jolts?: number[];
  seed?: number;
  /** Camera and look this clip was shot with; editable later. */
  cameraId?: string;
  strength?: number;
  exposure?: number;
  thumbnailUri?:string;
  hasAudio?:boolean;
  width?:number;
  height?:number;
  id: string;
  uri: string;
  durationMs: number;
  fileSizeBytes: number;
  createdAt: number;
}

/** Length on screen after trimming and speed. */
export const shownMs = (c: Pick<RecordedChunk, 'kind' | 'durationMs' | 'trimStartMs' | 'trimEndMs' | 'speed'>): number =>
  c.kind === 'image' ? c.durationMs : Math.max(100, ((c.trimEndMs || c.durationMs) - (c.trimStartMs ?? 0)) / (c.speed || 1));

export interface SessionCatalog {
  sessionId: string;
  createdAt: number;
  cameraProfileId: string;
  chunks: RecordedChunk[];
  totalDurationMs: number;
  plan?: FilmPlan;
  /** The person's own choice of clips is stored (since 1.3). */
  picks?: boolean;
  /** When the last film was finished: the next recording starts a new one. */
  builtAt?: number;
}

/** Clips lying further apart than this were shot on another occasion. */
export const SHOOT_GAP_MS = 45 * 60_000;
/** Clips of one occasion together, the newest occasion first, clips inside in the order of shooting. */
export function shoots(chunks: RecordedChunk[]): RecordedChunk[][] {
  const groups: RecordedChunk[][] = [];
  for (const c of [...chunks].sort((a, b) => a.createdAt - b.createdAt)) {
    const last = groups[groups.length - 1], before = last?.[last.length - 1];
    if (before && c.createdAt - c.durationMs - before.createdAt < SHOOT_GAP_MS) last.push(c); else groups.push([c]);
  }
  return groups.reverse();
}
/** One clip becomes two at this moment of its source; with a frozen picture between them if a still is given. */
export function splitChunk(c: RecordedChunk, atMs: number, still?: { uri: string; sizeBytes: number; holdMs: number }): Omit<RecordedChunk, 'id'>[] {
  const { id: _id, ...own } = c, start = c.trimStartMs ?? 0, end = c.trimEndMs || c.durationMs, at = Math.round(atMs);
  const before = at - start >= 200, after = end - at >= 200;
  const frozen: Omit<RecordedChunk, 'id'>[] = still ? [{ kind: 'image', uri: still.uri, thumbnailUri: still.uri, fileSizeBytes: still.sizeBytes, durationMs: still.holdMs, createdAt: c.createdAt, cameraId: c.cameraId, strength: c.strength, exposure: c.exposure, adjust: c.adjust, lens: c.lens, plain: c.plain, place: c.place, coords: c.coords, seed: c.seed, off: c.off }] : [];
  if (!still && !(before && after)) throw new Error('Здесь кусок не разрезать: слишком близко к краю');
  return [
    ...before ? [{ ...own, trimEndMs: at, leave: 'none' as const, jolts: c.jolts?.filter(t => t < at) }] : [], ...frozen,
    ...after ? [{ ...own, trimStartMs: at, enter: before || still ? 'none' as const : own.enter, label: undefined, jolts: c.jolts?.filter(t => t >= at) }] : [],
  ];
}

export interface ExportResult {
  success: boolean;
  outputUri: string;
  durationMs: number;
  fileSizeBytes?: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
  error?: string;
}
