
import { cpSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(
  new URL('../node_modules/cesium/Build/Cesium/', import.meta.url),
)

const destination = fileURLToPath(
  new URL('../public/cesium/', import.meta.url),
)

const directories = [
  'Assets',
  'ThirdParty',
  'Widgets',
  'Workers',
]

for (const directory of directories) {
  if (!existsSync(join(source, directory))) {
    throw new Error(`Missing Cesium directory: ${directory}`)
  }
}

mkdirSync(destination, { recursive: true })

for (const directory of directories) {
  const target = join(destination, directory)

  rmSync(target, { recursive: true, force: true })

  cpSync(
    join(source, directory),
    target,
    { recursive: true },
  )

  console.log(`[Cesium] Prepared ${directory}`)
}

console.log('[Cesium] Runtime assets ready.')
