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
  DirectionalLight,
  createGooglePhotorealistic3DTileset,
  type Cesium3DTileset,
  type CustomDataSource,
  createWorldTerrainAsync,
} from 'cesium'

import './Globe.css'
import { createEnhancedSkyBox } from './spaceSky'
import { createGeographyLayer } from './geographyLayer'

// Sentinel-2 is the non-Bing imagery source for the tracking globe.
const SENTINEL_2_ASSET_ID = 3954
// Keep orbital lighting at a distance and photorealistic city rendering
// nearer the surface. Hysteresis avoids rapid switching around the threshold.
const ENTER_PHOTOREALISTIC_HEIGHT = 600_000
const EXIT_PHOTOREALISTIC_HEIGHT = 900_000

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
  const geographyRef = useRef<CustomDataSource | null>(null)
  const forceMapRef = useRef(false)
  const exploreModeRef = useRef(isExploreMode)
  const closeRangeRef = useRef(false)
  const photorealisticRequestStarted = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [imagerySource, setImagerySource] = useState<'local' | 'sentinel-2'>('local')
  const [terrainSource, setTerrainSource] = useState<'ellipsoid' | 'ion'>('ellipsoid')
  const [isCloseRange, setIsCloseRange] = useState(false)
  const [forceMap, setForceMap] = useState(false)
  const [skyStyle, setSkyStyle] = useState<'catalogue' | 'enhanced'>('catalogue')
  const [renderingMode, setRenderingMode] = useState<'terrain' | 'photorealistic'>('terrain')

  useEffect(() => {
    const container = containerRef.current

    if (!container) return

    let viewer: Viewer | undefined
    let disposed = false
    let removePreUpdate: (() => void) | undefined

    try {
      // Start with bundled imagery and an ellipsoid so Earth remains
      // available even without a Cesium ion token or network connection.
      const catalogueSky = SkyBox.createEarthSkyBox()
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
        skyBox: catalogueSky,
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

      const activeViewer = viewer
      const isActive = () => !disposed && !activeViewer.isDestroyed()

      // Give the original catalogue softer stars and subtle galactic haze.
      // If image processing is unavailable, the native skybox stays visible.
      void createEnhancedSkyBox(catalogueSky).then(enhanced => {
        if (!isActive()) {
          if (!enhanced.isDestroyed()) enhanced.destroy()
          return
        }
        activeViewer.scene.skyBox = enhanced
        if (!catalogueSky.isDestroyed()) catalogueSky.destroy()
        setSkyStyle('enhanced')
        activeViewer.scene.requestRender()
      }).catch(() => {
        if (isActive()) console.warn("[God's Eye] Enhanced sky unavailable; using catalogue sky.")
      })

      // Artistic directional lighting follows the camera, consistently
      // placing the bright side toward the upper left. It is NOT a live
      // solar day/night terminator or an astronomical observation.
      const scene = activeViewer.scene
      const defaultLight = scene.light
      const orbitLight = new DirectionalLight({ direction: new Cartesian3(1, 0, 0) })

      const updateOrbit = () => {
        const camera = activeViewer.camera
        const height = camera.positionCartographic.height
        const close = closeRangeRef.current
          ? height < EXIT_PHOTOREALISTIC_HEIGHT
          : height <= ENTER_PHOTOREALISTIC_HEIGHT

        if (close !== closeRangeRef.current) {
          closeRangeRef.current = close
          setIsCloseRange(close)
        }

        const globe = scene.globe
        if (!globe) return
        const lit = !close && globe.show

        globe.enableLighting = lit
        globe.dynamicAtmosphereLighting = true
        globe.dynamicAtmosphereLightingFromSun = false
        globe.showGroundAtmosphere = true
        globe.lightingFadeOutDistance = 1_000_000
        globe.lightingFadeInDistance = 4_000_000
        scene.light = lit ? orbitLight : defaultLight

        if (lit) {
          const direction = camera.directionWC
          const right = camera.rightWC
          const up = camera.upWC
          const target = orbitLight.direction
          target.x = direction.x + 0.85 * right.x - 0.25 * up.x
          target.y = direction.y + 0.85 * right.y - 0.25 * up.y
          target.z = direction.z + 0.85 * right.z - 0.25 * up.z
          Cartesian3.normalize(target, target)
        }
      }

      updateOrbit()
      removePreUpdate = scene.preUpdate.addEventListener(updateOrbit)

      // Map details are independent of imagery credentials and remain
      // separate from the Google photorealistic tileset.
      try {
        const geography = createGeographyLayer()
        geography.show = exploreModeRef.current
        geographyRef.current = geography
        void activeViewer.dataSources.add(geography).then(() => {
          if (isActive()) activeViewer.scene.requestRender()
        }).catch(() => {
          if (isActive()) console.warn("[God's Eye] Map details unavailable.")
        })
      } catch {
        console.warn("[God's Eye] Map details unavailable.")
      }

      const token = getIonToken()

      if (token) {
        Ion.defaultAccessToken = token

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

        void createWorldTerrainAsync({ requestVertexNormals: true }).then((provider) => {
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
      removePreUpdate?.()
      closeRangeRef.current = false
      tilesetRef.current = null
      geographyRef.current = null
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
    forceMapRef.current = forceMap
    const viewer = viewerRef.current
    const tileset = tilesetRef.current
    if (!viewer || viewer.isDestroyed() || !viewer.scene.globe) return
    const geography = geographyRef.current
    if (tileset && isExploreMode && isCloseRange && !forceMap) {
      if (geography) geography.show = false
      viewer.scene.globe.show = false
      tileset.show = true
      setRenderingMode('photorealistic')
    } else {
      if (tileset) tileset.show = false
      viewer.scene.globe.show = true
      if (geography) geography.show = isExploreMode
      setRenderingMode('terrain')
    }
    viewer.scene.requestRender()
  }, [isExploreMode, isCloseRange, forceMap])

  useEffect(() => {
    // Explicit opt-in protects the owner's Cesium ion usage quota.
    const enabled = import.meta.env.VITE_ENABLE_PHOTOREALISTIC_3D === 'true'
    const viewer = viewerRef.current
    if (!enabled || !getIonToken() || !isExploreMode || !isCloseRange || forceMap || !viewer ||
        viewer.isDestroyed() || !viewer.scene.globe ||
        photorealisticRequestStarted.current) return

    // Defer one turn so a StrictMode setup/cleanup does not consume an
    // extra provider request. Only request once per mounted viewer.
    const timer = window.setTimeout(() => {
      if (viewerRef.current !== viewer || viewer.isDestroyed() ||
          !exploreModeRef.current || !closeRangeRef.current || forceMapRef.current || photorealisticRequestStarted.current) return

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

        if (exploreModeRef.current && closeRangeRef.current && !forceMapRef.current) {
          if (geographyRef.current) geographyRef.current.show = false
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
  }, [isExploreMode, isCloseRange, forceMap])

  return (
    <div className="globe-wrapper">
      <div
        ref={containerRef}
        className="globe-container"
        aria-label="Interactive 3D Earth"
        data-imagery-source={imagerySource}
        data-terrain-source={terrainSource}
        data-rendering-mode={renderingMode}
        data-sky-style={skyStyle}
        data-map-details={isExploreMode && renderingMode === 'terrain' ? 'visible' : 'hidden'}
      />

      {isExploreMode && isCloseRange && !error &&
        (renderingMode === 'photorealistic' || forceMap) && (
        <button
          type="button"
          className="globe-map-toggle glass glass-interactive"
          onClick={() => setForceMap(previous => !previous)}
        >
          {forceMap ? 'Show 3D imagery' : 'Show map labels'}
        </button>
      )}

      {error && (
        <div className="globe-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
