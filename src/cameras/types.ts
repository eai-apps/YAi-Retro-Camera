/** A camera is data: look, body, stamp, transport and sound. The engine never knows camera names. */
export type CameraKind = 'cine' | 'tape' | 'film' | 'digital' | 'instant';
export type BodyModel = 'super8' | 'cine16' | 'handcrank' | 'camcorder' | 'handycam' | 'compact' | 'disposable'
    | 'digicam' | 'instant' | 'slr' | 'rangefinder' | 'night' | 'toy' | 'folding' | 'studio' | 'phone' | 'tv' | 'dome' | 'webcam';
export type StampStyle = 'quartz' | 'tape' | 'dv' | 'digicam' | 'none';
export type Paper = 'none' | 'instant' | 'film35' | 'slide' | 'booth' | 'booth3' | 'grid' | 'duo' | 'contact' | 'white' | 'wide' | 'cinema' | 'half' | 'collage' | 'poster' | 'magazine' | 'stamp' | 'postcard' | 'calendar' | 'newspaper' | 'eras' | 'deckle' | 'dated' | 'rounded' | 'cabinet' | 'oval' | 'case' | 'glass' | 'peel' | 'album' | 'worn' | 'neg120' | 'gold';
export interface CameraFilterConfig { [key: string]: number }
/** Colours of the camera body the whole interface is built from. */
export interface BodySkin {
    plate: [string, string];      // top plate, light to dark
    plateInk: string;
    leather: [string, string];    // grip covering, light to dark
    ink: string;
    accent: string;
}
export interface CameraProfile {
    id: string;
    name: string;
    /** International name, as if engraved on the body. Our own words, no trademarks. */
    mark: string;
    year: string;
    kind: CameraKind;
    group: 'Кино' | 'Старые снимки' | 'Плёнка' | 'Кассета и цифра' | 'Необычные' | 'Фотосессия' | 'Без эффектов' | 'Фильтры' | 'Старые телефоны';
    note: string;
    model: BodyModel;
    skin: BodySkin;
    stamp: StampStyle;
    /** The recording carries the camcorder's own screen: tape counter, speed, battery. */
    screen?: boolean;
    paper: Paper;
    /** Frames per second of the finished film; 30 keeps every recorded frame. */
    fps: number;
    /** Character of the «as the camera hears it» sound. */
    sound: { lowpass: number; highpass: number; hiss: number; motor: number };
    isPaid: boolean;
    filterConfig: CameraFilterConfig;
}
