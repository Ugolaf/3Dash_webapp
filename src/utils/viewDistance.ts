/** Camera distance up to which the base limits below already show everything. */
const BASE_RADIUS = 40;
const BASE_FAR = 100;
const BASE_FOG_START = 70;
const BASE_FOG_END = 85;

export interface ViewDistance {
  /** Far clipping plane: nothing is drawn beyond it. */
  far: number;
  /** Fog fading the ground grid into the background. */
  fogStart: number;
  fogEnd: number;
}

/**
 * How far the scene is drawn for a camera `radius` metres from its target.
 * The limits move back with the camera: a portrait phone needs 100 m and more
 * to fit a whole lot, where fixed limits cut the house out of the picture.
 */
export function viewDistance(radius: number): ViewDistance {
  const extra = Math.max(0, radius - BASE_RADIUS);
  return { far: BASE_FAR + extra, fogStart: BASE_FOG_START + extra, fogEnd: BASE_FOG_END + extra };
}
