import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Viewer,
  Cartesian3,
  ImageryLayer,
  TileMapServiceImageryProvider,
  EllipsoidTerrainProvider,
  buildModuleUrl,
  Ion,
  IonImageryProvider,
  SkyBox,
  SkyAtmosphere,
  createGooglePhotorealistic3DTileset,
  type Cesium3DTileset,
  createWorldTerrainAsync,
} from 'cesium'

import './Globe.css'

// Sentinel-2 is the non-Bing imagery source for the tracking globe.
const SENTINEL_2_ASSET_ID = 3954

function getIonToken(): string | undefined {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()

  // Treat an empty value or the configuration template as unconfigured.
  if (!token || /^(your|replace|change|example|placeholder|<)/i.test(token)) {
    return undefined
  }

  return token
}

export default function Globe({ isExploreMode = true }: { isExploreMode?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const tilesetRef = useRef<Cesium3DTileset | null>(null)
  const exploreModeRef = useRef(isExploreMode)
  const photorealisticRequestStarted = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [imagerySource, setImagerySource] = useState<'local' | 'sentinel-2'>('local')
  const [terrainSource, setTerrainSource] = useState<'ellipsoid' | 'ion'>('ellipsoid')
  const [renderingMode, setRenderingMode] = useState<'terrain' | 'photorealistic'>('terrain')

  useEffect(() => {
    const container = containerRef.current

    if (!container) return

    let viewer: Viewer | undefined
    let disposed = false

    try {
      // Start with bundled imagery and an ellipsoid so Earth remains
      // available even without a Cesium ion token or network connection.
      viewer = new Viewer(container, {
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: true,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        selectionIndicator: false,
        infoBox: false,
        skyBox: SkyBox.createEarthSkyBox(),
        skyAtmosphere: new SkyAtmosphere(),

        baseLayer: ImageryLayer.fromProviderAsync(
          TileMapServiceImageryProvider.fromUrl(
            buildModuleUrl('Assets/Textures/NaturalEarthII'),
          ),
        ),

        terrainProvider: new EllipsoidTerrainProvider(),

        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
      })

      viewerRef.current = viewer

      // Sharpen the rendered scene on high-density displays without using
      // the full native resolution of every high-DPI mobile screen.
      viewer.resolutionScale = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1))

      viewer.camera.setView({
        destination: Cartesian3.fromDegrees(
          -30,
          20,
          24000000,
        ),
      })

      const token = getIonToken()

      if (token) {
        Ion.defaultAccessToken = token

        const activeViewer = viewer
        const isActive = () => !disposed && !activeViewer.isDestroyed()

        // Keep NaturalEarthII underneath the Sentinel-2 imagery as a fallback.
        // Do not use Bing imagery in the tracking platform.
        void IonImageryProvider.fromAssetId(SENTINEL_2_ASSET_ID).then((provider) => {
          if (!isActive()) return

          activeViewer.imageryLayers.addImageryProvider(provider)
          setImagerySource('sentinel-2')
          activeViewer.scene.requestRender()
        }).catch(() => {
          if (!isActive()) return

          // Do not log provider errors that could contain access-token URLs.
          console.warn('[God\'s Eye] Sentinel-2 imagery unavailable; using local imagery.')
        })

        void createWorldTerrainAsync().then((provider) => {
          if (!isActive()) return

          activeViewer.terrainProvider = provider
          setTerrainSource('ion')
          activeViewer.scene.requestRender()
        }).catch(() => {
          if (!isActive()) return

          console.warn('[God\'s Eye] Cesium ion terrain unavailable; using ellipsoid terrain.')
        })
      }
    } catch (cause) {
      console.error('Failed to initialize Cesium:', cause)

      if (viewer && !viewer.isDestroyed()) {
        viewer.destroy()
      }

      viewerRef.current = null
      setError('Unable to initialize the 3D globe.')
    }

    return () => {
      disposed = true
      tilesetRef.current = null
      photorealisticRequestStarted.current = false

      if (viewer && !viewer.isDestroyed()) {
        viewer.destroy()
      }

      viewerRef.current = null
    }
  }, [])

  // Switch already-loaded map layers before paint. Google 3D content and
  // the separate tracking globe must never be rendered together.
  useLayoutEffect(() => {
    exploreModeRef.current = isExploreMode
    const viewer = viewerRef.current
    const tileset = tilesetRef.current
    if (!viewer || viewer.isDestroyed() || !viewer.scene.globe || !tileset) return

    if (isExploreMode) {
      viewer.scene.globe.show = false
      tileset.show = true
      setRenderingMode('photorealistic')
    } else {
      tileset.show = false
      viewer.scene.globe.show = true
      setRenderingMode('terrain')
    }
    viewer.scene.requestRender()
  }, [isExploreMode])

  useEffect(() => {
    // Explicit opt-in protects the owner's Cesium ion usage quota.
    const enabled = import.meta.env.VITE_ENABLE_PHOTOREALISTIC_3D === 'true'
    const viewer = viewerRef.current
    if (!enabled || !getIonToken() || !isExploreMode || !viewer ||
        viewer.isDestroyed() || !viewer.scene.globe ||
        photorealisticRequestStarted.current) return

    // Defer one turn so a StrictMode setup/cleanup does not consume an
    // extra provider request. Only request once per mounted viewer.
    const timer = window.setTimeout(() => {
      if (viewerRef.current !== viewer || viewer.isDestroyed() ||
          !exploreModeRef.current || photorealisticRequestStarted.current) return

      photorealisticRequestStarted.current = true

      // No separate Google API key: CesiumJS uses the existing ion access.
      // Geocoding is disabled, so no non-Google geocoder can be used.
      void createGooglePhotorealistic3DTileset(
        { onlyUsingWithGoogleGeocoder: true },
        { showCreditsOnScreen: true, maximumScreenSpaceError: 16 },
      ).then((tileset) => {
        if (viewerRef.current !== viewer || viewer.isDestroyed() || !viewer.scene.globe) {
          if (!tileset.isDestroyed()) tileset.destroy()
          return
        }

        // Add hidden first, then switch the entire surface atomically.
        tileset.show = false
        viewer.scene.primitives.add(tileset)
        tilesetRef.current = tileset

        if (exploreModeRef.current) {
          viewer.scene.globe.show = false
          tileset.show = true
          setRenderingMode('photorealistic')
        }

        viewer.scene.requestRender()
      }).catch(() => {
        if (viewerRef.current !== viewer || viewer.isDestroyed()) return

        console.warn("[God's Eye] Photorealistic tiles unavailable; using the tracking globe.")
      })
    }, 0)

    return () => window.clearTimeout(timer)
  }, [isExploreMode])

  return (
    <div className="globe-wrapper">
      <div
        ref={containerRef}
        className="globe-container"
        aria-label="Interactive 3D Earth"
        data-imagery-source={imagerySource}
        data-terrain-source={terrainSource}
        data-rendering-mode={renderingMode}
      />

      {error && (
        <div className="globe-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
