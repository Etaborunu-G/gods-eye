import { Cartesian2, Ellipsoid, Math as CesiumMath, type Camera } from 'cesium'

export interface MapCenterCoordinates {
  latitude: string
  longitude: string
}

function formatDegrees(radians: number): string {
  // Normalise rounded negative zero so the equator and prime meridian
  // don't display a misleading minus sign.
  return Number(CesiumMath.toDegrees(radians).toFixed(4)).toFixed(4) + '°'
}

/** Geographic reference point beneath the centre of the rendered viewport.
 * Use the WGS84 ellipsoid, not imagery, terrain, tiles or tracked entities.
 * A camera directed towards empty space has no ground reference.
 */
export function readMapCenter(
  camera: Pick<Camera, 'pickEllipsoid'>,
  canvas: Pick<HTMLCanvasElement, 'clientWidth' | 'clientHeight'>,
): MapCenterCoordinates | null {
  if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return null
  const ellipsoid = Ellipsoid.WGS84
  const center = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2)
  const position = camera.pickEllipsoid(center, ellipsoid)
  if (!position) return null
  const cartographic = ellipsoid.cartesianToCartographic(position)
  if (!cartographic || !Number.isFinite(cartographic.latitude) ||
      !Number.isFinite(cartographic.longitude)) return null

  return {
    latitude: formatDegrees(cartographic.latitude),
    longitude: formatDegrees(cartographic.longitude),
  }
}
