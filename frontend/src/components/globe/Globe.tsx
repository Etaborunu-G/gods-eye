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
  type CustomShader,
  createWorldTerrainAsync,
} from 'cesium'

import './Globe.css'
import { readMapCenter, type MapCenterCoordinates } from './mapCenterCoordinates'
import { TrackingLayer } from './trackingLayer'
import type { Telemetry } from '../../telemetry/model'
import { createEnhancedSkyBox } from './spaceSky'
import { createGeographyLayer } from './geographyLayer'
import { mapDetailOpacity } from './mapDetailVisibility'
import { createPhotorealisticShadow, updatePhotorealisticShadow } from './photorealisticShadow'

// Sentinel-2 is the non-Bing imagery source for the tracking globe.
const SENTINEL_2_ASSET_ID = 3954
// Google Maps 2D Labels Only, from Cesium ion's curated asset depot.
// Drape this Google layer on Google 3D Tiles, never on the tracking map.
const GOOGLE_LABELS_ASSET_ID = 3830185

function getIonToken(): string | undefined {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()

  // Treat an empty value or the configuration template as unconfigured.
  if (!token || /^(your|replace|change|example|placeholder|<)/i.test(token)) {
    return undefined
  }

  return token
}

const EMPTY_TELEMETRY: readonly Telemetry[] = []

export default function Globe({
  isExploreMode = true,
  telemetry = EMPTY_TELEMETRY,
  onCoordinatesChange,
}: {
  isExploreMode?: boolean
  telemetry?: readonly Telemetry[]
  onCoordinatesChange?: (coordinates: MapCenterCoordinates | null) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const coordinatesCallback = useRef(onCoordinatesChange)
  useLayoutEffect(() => {
    coordinatesCallback.current = onCoordinatesChange
  }, [onCoordinatesChange])
  const trackingLayerRef = useRef<TrackingLayer | null>(null)
  const tilesetRef = useRef<Cesium3DTileset | null>(null)
  const photorealisticShadowRef = useRef<CustomShader | null>(null)
  const geographyRef = useRef<CustomDataSource | null>(null)
  const googleLabelsRef = useRef<ImageryLayer | null>(null)
  const googleLabelsRequestStarted = useRef(false)
  const exploreModeRef = useRef(isExploreMode)
  const photorealisticRequestStarted = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [imagerySource, setImagerySource] = useState<'local' | 'sentinel-2'>('local')
  const [terrainSource, setTerrainSource] = useState<'ellipsoid' | 'ion'>('ellipsoid')
  const [googleLabelsStatus, setGoogleLabelsStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [skyStyle, setSkyStyle] = useState<'catalogue' | 'enhanced'>('catalogue')
  const [renderingMode, setRenderingMode] = useState<'terrain' | 'photorealistic'>('terrain')

  useEffect(() => {
    const container = containerRef.current

    if (!container) return

    let viewer: Viewer | undefined
    let disposed = false
    let removePreUpdate: (() => void) | undefined
    let removePostRender: (() => void) | undefined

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
      trackingLayerRef.current = new TrackingLayer(viewer.entities)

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
        const globe = scene.globe
        if (!globe) return
        const opacity = mapDetailOpacity(height)
        const geography = geographyRef.current
        if (geography) geography.show = exploreModeRef.current && globe.show && opacity > 0
        const googleLabels = googleLabelsRef.current
        if (googleLabels) {
          googleLabels.alpha = opacity
          googleLabels.show = exploreModeRef.current && !globe.show && opacity > 0
        }

        // Apply orbital lighting to the scene. The terrain globe responds
        // directly. An independent material shader supplies the matching
        // directional shadow for baked/unlit photorealistic tiles.
        const lit = height > 1_000_000

        globe.enableLighting = lit && globe.show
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
        const shadow = photorealisticShadowRef.current
        if (shadow && tilesetRef.current?.show) {
          updatePhotorealisticShadow(shadow, orbitLight.direction, height)
        }
      }

      updateOrbit()
      removePreUpdate = scene.preUpdate.addEventListener(updateOrbit)

      // A rendered frame follows camera navigation and viewport resizing.
      // Publish only changes at the HUD's displayed precision.
      let lastCoordinates: MapCenterCoordinates | null | undefined
      removePostRender = scene.postRender.addEventListener(() => {
        if (!isActive() || !coordinatesCallback.current) return
        const coordinates = readMapCenter(activeViewer.camera, scene.canvas)
        if (lastCoordinates !== undefined &&
            lastCoordinates?.latitude === coordinates?.latitude &&
            lastCoordinates?.longitude === coordinates?.longitude) return
        lastCoordinates = coordinates
        coordinatesCallback.current(coordinates)
      })

      // Map details are independent of imagery credentials and remain
      // separate from the Google photorealistic tileset.
      try {
        const geography = createGeographyLayer()
        geography.show = exploreModeRef.current && mapDetailOpacity(activeViewer.camera.positionCartographic.height) > 0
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

      trackingLayerRef.current = null
      viewerRef.current = null
      setError('Unable to initialize the 3D globe.')
    }

    return () => {
      disposed = true
      if (viewer && !viewer.isDestroyed()) trackingLayerRef.current?.clear()
      trackingLayerRef.current = null
      removePostRender?.()
      removePreUpdate?.()
      const shadow = photorealisticShadowRef.current
      photorealisticShadowRef.current = null
      tilesetRef.current = null
      geographyRef.current = null
      googleLabelsRef.current = null
      googleLabelsRequestStarted.current = false
      photorealisticRequestStarted.current = false

      if (viewer && !viewer.isDestroyed()) {
        viewer.destroy()
      }

      if (shadow && !shadow.isDestroyed()) shadow.destroy()
      viewerRef.current = null
    }
  }, [])

  // Switch already-loaded map layers before paint. Google 3D content and
  // the separate tracking globe must never be rendered together.
  useLayoutEffect(() => {
    exploreModeRef.current = isExploreMode
    if (isExploreMode) trackingLayerRef.current?.clear()
    const viewer = viewerRef.current
    const tileset = tilesetRef.current
    if (!viewer || viewer.isDestroyed() || !viewer.scene.globe) return
    const geography = geographyRef.current
    const googleLabels = googleLabelsRef.current
    const opacity = mapDetailOpacity(viewer.camera.positionCartographic.height)
    if (tileset && isExploreMode) {
      if (geography) geography.show = false
      viewer.scene.globe.show = false
      tileset.show = true
      if (googleLabels) {
        googleLabels.alpha = opacity
        googleLabels.show = opacity > 0
      }
      setRenderingMode('photorealistic')
    } else {
      if (googleLabels) googleLabels.show = false
      if (tileset) tileset.show = false
      viewer.scene.globe.show = true
      if (geography) geography.show = isExploreMode && opacity > 0
      setRenderingMode('terrain')
    }
    viewer.scene.requestRender()
  }, [isExploreMode])

  // Only the tracking layer changes with telemetry. Never show tracking
  // objects on the Google photorealistic Explore surface.
  useEffect(() => {
    const viewer = viewerRef.current
    const layer = trackingLayerRef.current
    if (!viewer || viewer.isDestroyed() || !layer) return
    if (layer.sync(isExploreMode ? EMPTY_TELEMETRY : telemetry)) viewer.scene.requestRender()
    if (containerRef.current) containerRef.current.dataset.trackedObjectCount = String(layer.count)
  }, [isExploreMode, telemetry])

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
        // The Google tile textures remain exactly as provided. The shader
        // only shades their rendered material, using the existing light.
        try {
          const shadow = createPhotorealisticShadow()
          tileset.customShader = shadow
          photorealisticShadowRef.current = shadow
        } catch {
          console.warn("[God's Eye] Photorealistic orbital shadow unavailable.")
        }
        viewer.scene.primitives.add(tileset)
        tilesetRef.current = tileset

        if (exploreModeRef.current) {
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
  }, [isExploreMode])

  // The photo surface persists across all Explore altitudes. Request the
  // compatible labels independently; absence of labels must not switch maps.
  useEffect(() => {
    const viewer = viewerRef.current
    const tileset = tilesetRef.current
    if (!isExploreMode || renderingMode !== 'photorealistic' ||
        !viewer || viewer.isDestroyed() || !tileset || tileset.isDestroyed() ||
        googleLabelsRequestStarted.current) return

    googleLabelsRequestStarted.current = true
    void IonImageryProvider.fromAssetId(GOOGLE_LABELS_ASSET_ID).then(provider => {
      if (viewerRef.current !== viewer || viewer.isDestroyed() ||
          tilesetRef.current !== tileset || tileset.isDestroyed()) return

      const layer = tileset.imageryLayers.addImageryProvider(provider)
      googleLabelsRef.current = layer
      const opacity = mapDetailOpacity(viewer.camera.positionCartographic.height)
      layer.alpha = opacity
      layer.show = exploreModeRef.current && tileset.show && opacity > 0
      setGoogleLabelsStatus('ready')
      viewer.scene.requestRender()
    }).catch(() => {
      if (viewerRef.current === viewer && !viewer.isDestroyed()) {
        // The restricted ion token may need the Labels Only asset added.
        // Never fall back to independent map content on Google 3D imagery.
        setGoogleLabelsStatus('unavailable')
        console.warn("[God's Eye] Google map labels unavailable; check ion asset 3830185 access and quota.")
      }
    })
  }, [isExploreMode, renderingMode])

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
        data-map-details={isExploreMode ? (renderingMode === 'terrain' ? 'natural-earth' : googleLabelsStatus === 'ready' ? 'google' : googleLabelsStatus) : 'hidden'}
      />

      {error && (
        <div className="globe-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
