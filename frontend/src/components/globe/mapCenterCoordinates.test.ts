import { Cartesian3, Cartesian2, Ellipsoid } from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { readMapCenter } from './mapCenterCoordinates'

const canvas = { clientWidth: 800, clientHeight: 600 }

describe('Map-centre coordinate readout', () => {
  it('uses the viewport centre and WGS84 ellipsoid, formatting signed decimal degrees', () => {
    const camera = { pickEllipsoid: vi.fn(() => Cartesian3.fromDegrees(-78.8567, 43.8971)) }
    expect(readMapCenter(camera, canvas)).toEqual({ latitude: '43.8971°', longitude: '-78.8567°' })
    expect(camera.pickEllipsoid).toHaveBeenCalledWith(new Cartesian2(400, 300), Ellipsoid.WGS84)
  })
  it('supports southern and eastern hemispheres', () => {
    const camera = { pickEllipsoid: () => Cartesian3.fromDegrees(151.2093, -33.8688) }
    expect(readMapCenter(camera, canvas)).toEqual({ latitude: '-33.8688°', longitude: '151.2093°' })
  })
  it('normalises rounded negative zero', () => {
    const camera = { pickEllipsoid: () => Cartesian3.fromDegrees(-0.00001, -0.00001) }
    expect(readMapCenter(camera, canvas)).toEqual({ latitude: '0.0000°', longitude: '0.0000°' })
  })
  it('returns no coordinates if the centre points into space or viewport is hidden', () => {
    const camera = { pickEllipsoid: vi.fn(() => undefined) }
    expect(readMapCenter(camera, canvas)).toBeNull()
    expect(readMapCenter(camera, { clientWidth: 0, clientHeight: 600 })).toBeNull()
    expect(camera.pickEllipsoid).toHaveBeenCalledTimes(1)
  })
})
