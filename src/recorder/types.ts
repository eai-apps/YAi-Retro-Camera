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
  /** Already printed picture: joins the film as it is. */
  plain?: boolean;
  noStamp?: boolean;
  /** Words over this piece. */
  label?: string;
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
