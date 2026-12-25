export * from './catalog';
export * from './types';
import type { CameraProfile } from './types';
let marks = false;
/** Names in the person's language or as engraved on the body. */
export const setMarks = (on: boolean) => { marks = on; };
export const nameOf = (c: CameraProfile) => marks ? c.mark : c.name;
