import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import Globe from './Globe'

const cesium = vi.hoisted(() => {
  const globe = { show: true, enableLighting: false }
  const frame = { callback: undefined as (() => void) | undefined }
  const postFrame = { callback: undefined as (() => void) | undefined }
  const geography = { show: false }
  const shadow = { isDestroyed: vi.fn(() => false), destroy: vi.fn() }
  const sky = { isDestroyed: vi.fn(() => false), destroy: vi.fn() }
  const viewer = {
    camera: {
      setView: vi.fn(),
      positionCartographic: { height: 24_000_000 },
      directionWC: { x: 0, y: 0, z: -1 },
      rightWC: { x: 1, y: 0, z: 0 },
      upWC: { x: 0, y: 1, z: 0 },
    },
    dataSources: { add: vi.fn(async (source: unknown) => source) },
    imageryLayers: { addImageryProvider: vi.fn() },
    terrainProvider: {} as unknown,
    scene: {
      requestRender: vi.fn(), globe, primitives: { add: vi.fn() },
      light: {}, skyBox: sky,
      canvas: { clientWidth: 800, clientHeight: 600 },
      postRender: { addEventListener: vi.fn((callback: () => void) => {
        postFrame.callback = callback
        return () => { postFrame.callback = undefined }
      }) },
      preUpdate: { addEventListener: vi.fn((callback: () => void) => {
        frame.callback = callback
        return () => { frame.callback = undefined }
      }) },
    },
    resolutionScale: 1,
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
  }

  return {
    viewer, frame, postFrame, sky, geography, shadow,
    readMapCenter: vi.fn(),
    trackingSync: vi.fn(), trackingClear: vi.fn(),
    createShadow: vi.fn(() => shadow),
    updateShadow: vi.fn(),
    createGeography: vi.fn(() => geography),
    enhanceSky: vi.fn(),
    ion: { defaultAccessToken: '' },
    localImagery: vi.fn(),
    worldImagery: vi.fn(),
    skyBox: vi.fn(),
    photorealisticTiles: vi.fn(),
    worldTerrain: vi.fn(),
  }
})

vi.mock('cesium', () => ({
  Viewer: class {
    constructor(_container: HTMLElement, options: { terrainProvider: unknown }) {
      cesium.viewer.terrainProvider = options.terrainProvider
      cesium.viewer.scene.globe.show = true
      return cesium.viewer
    }
  },
  Cartesian3: class {
    constructor(public x = 0, public y = 0, public z = 0) {}
    static fromDegrees = vi.fn()
    static normalize(v: { x: number; y: number; z: number }, out: { x: number; y: number; z: number }) {
      const size = Math.hypot(v.x, v.y, v.z)
      out.x = v.x / size
      out.y = v.y / size
      out.z = v.z / size
      return out
    }
  },
  DirectionalLight: class {
    direction: { x: number; y: number; z: number }
    constructor(options: { direction: { x: number; y: number; z: number } }) {
      this.direction = options.direction
    }
  },
  ImageryLayer: { fromProviderAsync: vi.fn() },
  TileMapServiceImageryProvider: { fromUrl: cesium.localImagery },
  EllipsoidTerrainProvider: class {},
  buildModuleUrl: (path: string) => path,
  Ion: cesium.ion,
  IonImageryProvider: { fromAssetId: cesium.worldImagery },
  SkyBox: { createEarthSkyBox: cesium.skyBox },
  SkyAtmosphere: class {},
  createGooglePhotorealistic3DTileset: cesium.photorealisticTiles,
  createWorldTerrainAsync: cesium.worldTerrain,
}))

vi.mock('./mapCenterCoordinates', () => ({ readMapCenter: cesium.readMapCenter }))

vi.mock('./trackingLayer', () => ({
  TrackingLayer: class {
    count = 0
    sync = cesium.trackingSync
    clear = cesium.trackingClear
  },
}))
vi.mock('./spaceSky', () => ({ createEnhancedSkyBox: cesium.enhanceSky }))
vi.mock('./geographyLayer', () => ({ createGeographyLayer: cesium.createGeography }))
vi.mock('./photorealisticShadow', () => ({
  createPhotorealisticShadow: cesium.createShadow,
  updatePhotorealisticShadow: cesium.updateShadow,
}))

function zoom(height: number) {
  cesium.viewer.camera.positionCartographic.height = height
  act(() => cesium.frame.callback?.())
}

describe('Globe imagery and terrain', () => {
  const imagery = { name: 'world imagery' }
  const terrain = { name: 'world terrain' }
  const labelsProvider = { name: 'Google map labels' }
  const labelsLayer = { show: false, alpha: 0 }
  const tileset = {
    show: false,
    customShader: undefined as typeof cesium.shadow | undefined,
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
    imageryLayers: { addImageryProvider: vi.fn(() => labelsLayer) },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    cesium.ion.defaultAccessToken = ''
    cesium.geography.show = false
    cesium.localImagery.mockResolvedValue({})
    cesium.worldImagery.mockImplementation(async (id: number) => id === 3830185 ? labelsProvider : imagery)
    cesium.worldTerrain.mockResolvedValue(terrain)
    cesium.skyBox.mockReturnValue(cesium.sky)
    cesium.enhanceSky.mockResolvedValue({ isDestroyed: vi.fn(() => false), destroy: vi.fn() })
    cesium.viewer.camera.positionCartographic.height = 24_000_000
    tileset.show = false
    tileset.customShader = undefined
    labelsLayer.show = false
    labelsLayer.alpha = 0
    cesium.photorealisticTiles.mockResolvedValue(tileset)
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', '')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'false')
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it.each(['', 'your_cesium_ion_token_here'])(
    'uses bundled imagery and ellipsoid terrain without a configured token (%s)',
    (token) => {
      vi.stubEnv('VITE_CESIUM_ION_TOKEN', token)
      render(<Globe />)

      const globe = screen.getByLabelText('Interactive 3D Earth')
      expect(globe).toHaveAttribute('data-imagery-source', 'local')
      expect(globe).toHaveAttribute('data-terrain-source', 'ellipsoid')
      expect(cesium.localImagery).toHaveBeenCalledWith('Assets/Textures/NaturalEarthII')
      expect(cesium.worldImagery).not.toHaveBeenCalled()
      expect(cesium.worldTerrain).not.toHaveBeenCalled()
    },
  )

  it('loads world imagery and terrain with a configured token', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    render(<Globe />)

    await waitFor(() => {
      const globe = screen.getByLabelText('Interactive 3D Earth')
      expect(globe).toHaveAttribute('data-imagery-source', 'sentinel-2')
      expect(globe).toHaveAttribute('data-terrain-source', 'ion')
    })

    expect(cesium.ion.defaultAccessToken).toBe('test-only-token')
    expect(cesium.worldImagery).toHaveBeenCalledWith(3954)
    expect(cesium.skyBox).toHaveBeenCalled()
    expect(cesium.photorealisticTiles).not.toHaveBeenCalled()
    expect(cesium.viewer.imageryLayers.addImageryProvider).toHaveBeenCalledWith(imagery)
    expect(cesium.viewer.terrainProvider).toBe(terrain)
    expect(cesium.viewer.scene.requestRender).toHaveBeenCalled()
  })

  it('keeps local imagery if ion imagery fails but still loads terrain', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    cesium.worldImagery.mockRejectedValue(new Error('imagery unavailable'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<Globe />)

    await waitFor(() => {
      expect(screen.getByLabelText('Interactive 3D Earth'))
        .toHaveAttribute('data-terrain-source', 'ion')
      expect(warn).toHaveBeenCalled()
    })

    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-imagery-source', 'local')
    expect(cesium.viewer.imageryLayers.addImageryProvider).not.toHaveBeenCalled()
  })

  it('keeps ellipsoid terrain if ion terrain fails but still loads imagery', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    cesium.worldTerrain.mockRejectedValue(new Error('terrain unavailable'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<Globe />)

    await waitFor(() => {
      expect(screen.getByLabelText('Interactive 3D Earth'))
        .toHaveAttribute('data-imagery-source', 'sentinel-2')
      expect(warn).toHaveBeenCalled()
    })

    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-terrain-source', 'ellipsoid')
    expect(cesium.viewer.terrainProvider).not.toBe(terrain)
  })

  it('uses enhanced sky and orbital directional lighting in Explore and tracking modes', async () => {
    const { rerender } = render(<Globe />)
    await waitFor(() => {
      expect(screen.getByLabelText('Interactive 3D Earth'))
        .toHaveAttribute('data-sky-style', 'enhanced')
    })
    expect(cesium.viewer.scene.globe.enableLighting).toBe(true)
    zoom(300_000)
    expect(cesium.viewer.scene.globe.enableLighting).toBe(false)
    zoom(2_000_000)
    expect(cesium.viewer.scene.globe.enableLighting).toBe(true)
    rerender(<Globe isExploreMode={false} />)
    zoom(2_000_000)
    expect(cesium.viewer.scene.globe.enableLighting).toBe(true)
    zoom(300_000)
    expect(cesium.viewer.scene.globe.enableLighting).toBe(false)
  })

  it('shows geographic details in Explore even without a token, and hides them in tracking modes', () => {
    const { rerender } = render(<Globe />)
    expect(cesium.viewer.dataSources.add).toHaveBeenCalledWith(cesium.geography)
    expect(cesium.geography.show).toBe(false)
    zoom(4_000_000)
    expect(cesium.geography.show).toBe(true)
    rerender(<Globe isExploreMode={false} />)
    expect(cesium.geography.show).toBe(false)
    rerender(<Globe isExploreMode />)
    expect(cesium.geography.show).toBe(true)
  })

  it('keeps one photorealistic surface across all Explore altitudes and fades Google labels with zoom', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    const { rerender } = render(<Globe isExploreMode={false} />)
    expect(cesium.photorealisticTiles).not.toHaveBeenCalled()

    rerender(<Globe isExploreMode />)
    await waitFor(() => {
      expect(screen.getByLabelText('Interactive 3D Earth'))
        .toHaveAttribute('data-rendering-mode', 'photorealistic')
      expect(screen.getByLabelText('Interactive 3D Earth'))
        .toHaveAttribute('data-map-details', 'google')
    })

    // At orbital height, the Google surface is visible but labels are hidden.
    expect(cesium.photorealisticTiles).toHaveBeenCalledTimes(1)
    expect(cesium.worldImagery).toHaveBeenCalledWith(3830185)
    expect(tileset.customShader).toBe(cesium.shadow)
    expect(tileset.imageryLayers.addImageryProvider).toHaveBeenCalledWith(labelsProvider)
    expect(cesium.viewer.scene.globe.show).toBe(false)
    expect(tileset.show).toBe(true)
    expect(cesium.geography.show).toBe(false)
    expect(labelsLayer.show).toBe(false)

    zoom(9_000_000)
    expect(cesium.updateShadow).toHaveBeenLastCalledWith(cesium.shadow, expect.objectContaining({ x: expect.any(Number), y: expect.any(Number), z: expect.any(Number) }), 9_000_000)
    expect(labelsLayer.show).toBe(true)
    expect(labelsLayer.alpha).toBeCloseTo(0.5)
    zoom(300_000)
    expect(cesium.updateShadow).toHaveBeenLastCalledWith(cesium.shadow, expect.any(Object), 300_000)
    expect(labelsLayer.alpha).toBe(1)
    expect(tileset.show).toBe(true)
    zoom(24_000_000)
    expect(labelsLayer.show).toBe(false)
    expect(tileset.show).toBe(true)
    expect(cesium.viewer.scene.globe.show).toBe(false)
    expect(cesium.photorealisticTiles).toHaveBeenCalledTimes(1)

    zoom(4_000_000)
    rerender(<Globe isExploreMode={false} />)
    expect(labelsLayer.show).toBe(false)
    expect(tileset.show).toBe(false)
    expect(cesium.geography.show).toBe(false)
    expect(cesium.viewer.scene.globe.show).toBe(true)
    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-rendering-mode', 'terrain')

    rerender(<Globe isExploreMode />)
    expect(cesium.photorealisticTiles).toHaveBeenCalledTimes(1)
    expect(tileset.imageryLayers.addImageryProvider).toHaveBeenCalledTimes(1)
    expect(tileset.show).toBe(true)
    expect(labelsLayer.show).toBe(true)
    expect(cesium.viewer.scene.globe.show).toBe(false)
  })

  it('destroys the owned shadow shader when the viewer unmounts', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    const { unmount } = render(<Globe />)
    await waitFor(() => expect(tileset.customShader).toBe(cesium.shadow))
    unmount()
    expect(cesium.shadow.destroy).toHaveBeenCalledTimes(1)
  })

  it('keeps a delayed Google labels layer hidden after changing to a tracking mode', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    let resolveLabels!: (value: typeof labelsProvider) => void
    cesium.worldImagery.mockImplementation((id: number) => id === 3830185
      ? new Promise<typeof labelsProvider>(resolve => { resolveLabels = resolve })
      : Promise.resolve(imagery))
    const { rerender } = render(<Globe />)
    zoom(4_000_000)
    await waitFor(() => expect(cesium.worldImagery).toHaveBeenCalledWith(3830185))
    rerender(<Globe isExploreMode={false} />)
    resolveLabels(labelsProvider)
    await waitFor(() => expect(tileset.imageryLayers.addImageryProvider).toHaveBeenCalled())
    expect(labelsLayer.show).toBe(false)
    expect(tileset.show).toBe(false)
    expect(cesium.viewer.scene.globe.show).toBe(true)
  })

  it('preserves photorealistic Explore when the Google labels asset is unavailable', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    cesium.worldImagery.mockImplementation(async (id: number) => {
      if (id === 3830185) throw new Error('labels unavailable')
      return imagery
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<Globe />)
    await waitFor(() => {
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Google map labels unavailable'))
    })
    expect(tileset.show).toBe(true)
    expect(cesium.geography.show).toBe(false)
    expect(cesium.viewer.scene.globe.show).toBe(false)
    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-map-details', 'unavailable')
  })

  it('keeps the tracking map visible when Google 3D tiles cannot load', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    cesium.photorealisticTiles.mockRejectedValue(new Error('tiles unavailable'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    render(<Globe isExploreMode />)
    zoom(300_000)

    await waitFor(() => {
      expect(cesium.photorealisticTiles).toHaveBeenCalled()
      expect(warn).toHaveBeenCalled()
    })
    expect(cesium.viewer.scene.globe.show).toBe(true)
    expect(cesium.viewer.scene.primitives.add).not.toHaveBeenCalled()
    expect(cesium.geography.show).toBe(true)
    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-rendering-mode', 'terrain')
  })

  it('does not show a pending photorealistic tileset after leaving Explore', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    let resolveTiles!: (value: typeof tileset) => void
    cesium.photorealisticTiles.mockReturnValue(new Promise<typeof tileset>((resolve) => {
      resolveTiles = resolve
    }))

    const { rerender } = render(<Globe isExploreMode />)
    zoom(300_000)
    await waitFor(() => expect(cesium.photorealisticTiles).toHaveBeenCalled())

    rerender(<Globe isExploreMode={false} />)
    resolveTiles(tileset)

    await waitFor(() => {
      expect(cesium.viewer.scene.primitives.add).toHaveBeenCalledWith(tileset)
    })
    expect(tileset.show).toBe(false)
    expect(cesium.viewer.scene.globe.show).toBe(true)
    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-rendering-mode', 'terrain')
  })
  it('passes moving telemetry only to tracking modes and clears it in Explore', () => {
    const record = {
      object_id: 'SAT-001', object_type: 'satellite' as const,
      timestamp: '2026-12-29T12:00:00Z', latitude: 43, longitude: -79,
      altitude_m: 550_000, speed_mps: 7600, heading_deg: 90,
    }
    const { rerender, unmount } = render(<Globe isExploreMode telemetry={[record]} />)
    expect(cesium.trackingSync).toHaveBeenLastCalledWith([])
    rerender(<Globe isExploreMode={false} telemetry={[record]} />)
    expect(cesium.trackingSync).toHaveBeenLastCalledWith([record])
    const moved = { ...record, latitude: 44 }
    rerender(<Globe isExploreMode={false} telemetry={[moved]} />)
    expect(cesium.trackingSync).toHaveBeenLastCalledWith([moved])
    rerender(<Globe isExploreMode telemetry={[moved]} />)
    expect(cesium.trackingClear).toHaveBeenCalled()
    expect(cesium.trackingSync).toHaveBeenLastCalledWith([])
    unmount()
    expect(cesium.trackingClear).toHaveBeenCalled()
  })
  it('publishes changed map-centre coordinates and removes the frame listener', () => {
    const onCoordinatesChange = vi.fn()
    const initial = { latitude: '20.0000°', longitude: '-30.0000°' }
    cesium.readMapCenter.mockReturnValue(initial)
    const { unmount } = render(<Globe onCoordinatesChange={onCoordinatesChange} />)
    act(() => cesium.postFrame.callback?.())
    expect(onCoordinatesChange).toHaveBeenLastCalledWith(initial)
    cesium.readMapCenter.mockReturnValue({ ...initial })
    act(() => cesium.postFrame.callback?.())
    expect(onCoordinatesChange).toHaveBeenCalledTimes(1)
    const moved = { latitude: '21.0000°', longitude: '-31.0000°' }
    cesium.readMapCenter.mockReturnValue(moved)
    act(() => cesium.postFrame.callback?.())
    expect(onCoordinatesChange).toHaveBeenLastCalledWith(moved)
    cesium.readMapCenter.mockReturnValue(null)
    act(() => cesium.postFrame.callback?.())
    expect(onCoordinatesChange).toHaveBeenLastCalledWith(null)
    unmount()
    expect(cesium.postFrame.callback).toBeUndefined()
  })
})
