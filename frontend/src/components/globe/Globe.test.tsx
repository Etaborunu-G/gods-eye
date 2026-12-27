import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import Globe from './Globe'

const cesium = vi.hoisted(() => {
  const globe = { show: true }
  const viewer = {
    camera: { setView: vi.fn() },
    imageryLayers: { addImageryProvider: vi.fn() },
    terrainProvider: {} as unknown,
    scene: { requestRender: vi.fn(), globe, primitives: { add: vi.fn() } },
    resolutionScale: 1,
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
  }

  return {
    viewer,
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
  Cartesian3: { fromDegrees: vi.fn() },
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

describe('Globe imagery and terrain', () => {
  const imagery = { name: 'world imagery' }
  const terrain = { name: 'world terrain' }
  const tileset = { show: false, isDestroyed: vi.fn(() => false), destroy: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
    cesium.ion.defaultAccessToken = ''
    cesium.localImagery.mockResolvedValue({})
    cesium.worldImagery.mockResolvedValue(imagery)
    cesium.worldTerrain.mockResolvedValue(terrain)
    cesium.skyBox.mockReturnValue({})
    tileset.show = false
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

  it('loads Google 3D tiles only in Explore and hides them before showing tracking terrain', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    const { rerender } = render(<Globe isExploreMode={false} />)
    expect(cesium.photorealisticTiles).not.toHaveBeenCalled()

    rerender(<Globe isExploreMode />)

    await waitFor(() => {
      expect(screen.getByLabelText('Interactive 3D Earth'))
        .toHaveAttribute('data-rendering-mode', 'photorealistic')
    })

    expect(cesium.photorealisticTiles).toHaveBeenCalledTimes(1)
    expect(cesium.viewer.scene.globe.show).toBe(false)
    expect(tileset.show).toBe(true)

    rerender(<Globe isExploreMode={false} />)
    expect(tileset.show).toBe(false)
    expect(cesium.viewer.scene.globe.show).toBe(true)
    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-rendering-mode', 'terrain')

    rerender(<Globe isExploreMode />)
    expect(cesium.photorealisticTiles).toHaveBeenCalledTimes(1)
    expect(tileset.show).toBe(true)
    expect(cesium.viewer.scene.globe.show).toBe(false)
  })

  it('keeps the tracking map visible when Google 3D tiles cannot load', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-only-token')
    vi.stubEnv('VITE_ENABLE_PHOTOREALISTIC_3D', 'true')
    cesium.photorealisticTiles.mockRejectedValue(new Error('tiles unavailable'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    render(<Globe isExploreMode />)

    await waitFor(() => {
      expect(cesium.photorealisticTiles).toHaveBeenCalled()
      expect(warn).toHaveBeenCalled()
    })
    expect(cesium.viewer.scene.globe.show).toBe(true)
    expect(cesium.viewer.scene.primitives.add).not.toHaveBeenCalled()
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
})
