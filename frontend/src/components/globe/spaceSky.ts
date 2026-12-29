import { SkyBox } from 'cesium'

const faces = ['positiveX', 'negativeX', 'positiveY', 'negativeY', 'positiveZ', 'negativeZ'] as const
type Face = typeof faces[number]
type Sources = Record<Face, string>
type Direction = readonly [number, number, number]

// A single direction-space field spans all six faces, avoiding rectangular
// clouds and obvious seams at the cubemap edges.
export function cubeDirection(face: Face, u: number, v: number): Direction {
  let x: number, y: number, z: number
  switch (face) {
    case 'positiveX': [x, y, z] = [1, -v, -u]; break
    case 'negativeX': [x, y, z] = [-1, -v, u]; break
    case 'positiveY': [x, y, z] = [u, 1, v]; break
    case 'negativeY': [x, y, z] = [u, -1, -v]; break
    case 'positiveZ': [x, y, z] = [u, -v, 1]; break
    case 'negativeZ': [x, y, z] = [-u, -v, -1]; break
  }
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

// A low-contrast, procedurally shaded dust band. This is a visual enhancement,
// not an astronomical measurement. The underlying stars remain Cesium's atlas.
export function hazeColor([x, y, z]: Direction): readonly [number, number, number] {
  const planeDistance = Math.abs(-0.868 * x - 0.198 * y + 0.455 * z)
  const band = Math.exp(-Math.pow(planeDistance / 0.24, 2))
  const clouds = 0.50
    + 0.21 * Math.sin(8 * x + 13 * y + 10 * z)
    + 0.15 * Math.sin(21 * x - 17 * y + 27 * z)
    + 0.10 * Math.sin(48 * x + 37 * y - 44 * z)
    + 0.04 * Math.sin(95 * x - 73 * y + 83 * z)
  const dustLanes = 0.70 + 0.30 * Math.sin(36 * x + 28 * y + 18 * z)
  const haze = band * Math.max(0, clouds) * dustLanes
  return [Math.round(1 + 19 * haze), Math.round(2 + 20 * haze), Math.round(4 + 25 * haze)]
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Bundled star-map face unavailable'))
    image.src = url
  })
}

async function enhanceFace(face: Face, url: string): Promise<string> {
  const image = await loadImage(url)
  const size = Math.min(1024, image.naturalWidth)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  const dustCanvas = document.createElement('canvas')
  dustCanvas.width = dustCanvas.height = 192
  const dustContext = dustCanvas.getContext('2d')
  if (!context || !dustContext) throw new Error('Canvas unavailable')

  // Dust is deliberately low-resolution and smoothly scaled: the stars
  // themselves retain the sharper detail of the real bundled sky atlas.
  const dust = dustContext.createImageData(192, 192)
  for (let y = 0; y < 192; y++) {
    for (let x = 0; x < 192; x++) {
      const color = hazeColor(cubeDirection(face, 2 * x / 191 - 1, 2 * y / 191 - 1))
      const index = (y * 192 + x) * 4
      dust.data[index] = color[0]
      dust.data[index + 1] = color[1]
      dust.data[index + 2] = color[2]
      dust.data[index + 3] = 255
    }
  }
  dustContext.putImageData(dust, 0, 0)
  context.imageSmoothingQuality = 'high'
  context.drawImage(dustCanvas, 0, 0, size, size)

  // Screen blend preserves black space and gives brighter catalogued stars
  // a subtle soft halo without creating extra arbitrary white dots.
  context.globalCompositeOperation = 'screen'
  context.globalAlpha = 0.22
  context.filter = 'blur(1px)'
  context.drawImage(image, 0, 0, size, size)
  context.filter = 'none'
  context.globalAlpha = 0.72
  context.drawImage(image, 0, 0, size, size)
  return canvas.toDataURL('image/png')
}

let enhancedSources: Promise<Sources> | undefined

export async function createEnhancedSkyBox(fallback: SkyBox): Promise<SkyBox> {
  const source = fallback.sources as Partial<Sources>
  if (!faces.every(face => typeof source[face] === 'string')) {
    throw new Error('Bundled sky map source format unavailable')
  }

  // Reuse CPU-side textures across development-mode remounts. Each viewer
  // still receives its own SkyBox and owns its own WebGL resources.
  enhancedSources ??= Promise.all(faces.map(async face =>
    [face, await enhanceFace(face, source[face]!)] as const,
  )).then(entries => Object.fromEntries(entries) as Sources).catch(error => {
    enhancedSources = undefined
    throw error
  })

  return new SkyBox({ sources: await enhancedSources })
}
