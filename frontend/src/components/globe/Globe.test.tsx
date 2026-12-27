import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import Globe from './Globe'

const cesium = vi.hoisted(() => {
  const viewer = {
    camera: { setView: vi.fn() },
    imageryLayers: { addImageryProvider: vi.fn() },
    terrainProvider: {} as unknown,
    scene: { requestRender: vi.fn() },
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
  }

  return {
    viewer,
    ion: { defaultAccessToken: '' },
    localImagery: vi.fn(),
    worldImagery: vi.fn(),
    worldTerrain: vi.fn(),
  }
})

vi.mock('cesium', () => ({
  Viewer: class {
    constructor(_container: HTMLElement, options: { terrainProvider: unknown }) {
      cesium.viewer.terrainProvider = options.terrainProvider
      return cesium.viewer
    }
  },
  Cartesian3: { fromDegrees: vi.fn() },
  ImageryLayer: { fromProviderAsync: vi.fn() },
  TileMapServiceImageryProvider: { fromUrl: cesium.localImagery },
  EllipsoidTerrainProvider: class {},
  buildModuleUrl: (path: string) => path,
  Ion: cesium.ion,
  IonWorldImageryStyle: { AERIAL: 'aerial' },
  createWorldImageryAsync: cesium.worldImagery,
  createWorldTerrainAsync: cesium.worldTerrain,
}))

describe('Globe imagery and terrain', () => {
  const imagery = { name: 'world imagery' }
  const terrain = { name: 'world terrain' }

  beforeEach(() => {
    vi.clearAllMocks()
    cesium.ion.defaultAccessToken = ''
    cesium.localImagery.mockResolvedValue({})
    cesium.worldImagery.mockResolvedValue(imagery)
    cesium.worldTerrain.mockResolvedValue(terrain)
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', '')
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
      expect(globe).toHaveAttribute('data-imagery-source', 'ion')
      expect(globe).toHaveAttribute('data-terrain-source', 'ion')
    })

    expect(cesium.ion.defaultAccessToken).toBe('test-only-token')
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
        .toHaveAttribute('data-imagery-source', 'ion')
      expect(warn).toHaveBeenCalled()
    })

    expect(screen.getByLabelText('Interactive 3D Earth'))
      .toHaveAttribute('data-terrain-source', 'ellipsoid')
    expect(cesium.viewer.terrainProvider).not.toBe(terrain)
  })
})
