import { useEffect, useRef, useState } from 'react'
import {
  Viewer,
  Cartesian3,
  ImageryLayer,
  TileMapServiceImageryProvider,
  EllipsoidTerrainProvider,
  buildModuleUrl,
  Ion,
  IonWorldImageryStyle,
  createWorldImageryAsync,
  createWorldTerrainAsync,
} from 'cesium'

import './Globe.css'

function getIonToken(): string | undefined {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()

  // Treat an empty value or the configuration template as unconfigured.
  if (!token || /^(your|replace|change|example|placeholder|<)/i.test(token)) {
    return undefined
  }

  return token
}

export default function Globe() {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [imagerySource, setImagerySource] = useState<'local' | 'ion'>('local')
  const [terrainSource, setTerrainSource] = useState<'ellipsoid' | 'ion'>('ellipsoid')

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

      viewer.camera.setView({
        destination: Cartesian3.fromDegrees(
          -30,
          20,
          22000000,
        ),
      })

      const token = getIonToken()

      if (token) {
        Ion.defaultAccessToken = token

        const activeViewer = viewer
        const isActive = () => !disposed && !activeViewer.isDestroyed()

        // Keep NaturalEarthII underneath the aerial imagery as a fallback.
        // Imagery and terrain load independently.
        void createWorldImageryAsync({
          style: IonWorldImageryStyle.AERIAL,
        }).then((provider) => {
          if (!isActive()) return

          activeViewer.imageryLayers.addImageryProvider(provider)
          setImagerySource('ion')
          activeViewer.scene.requestRender()
        }).catch(() => {
          if (!isActive()) return

          // Do not log provider errors that could contain access-token URLs.
          console.warn('[God\'s Eye] Cesium ion imagery unavailable; using local imagery.')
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

      if (viewer && !viewer.isDestroyed()) {
        viewer.destroy()
      }

      viewerRef.current = null
    }
  }, [])

  return (
    <div className="globe-wrapper">
      <div
        ref={containerRef}
        className="globe-container"
        aria-label="Interactive 3D Earth"
        data-imagery-source={imagerySource}
        data-terrain-source={terrainSource}
      />

      {error && (
        <div className="globe-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
