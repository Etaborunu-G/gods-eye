// Orbital Explore is intentionally uncluttered. Zoom reveals the map
// overlay gradually without changing the underlying photorealistic surface.
export const MAP_DETAIL_START_HEIGHT = 12_000_000
export const MAP_DETAIL_FULL_HEIGHT = 6_000_000

export function mapDetailOpacity(height: number): number {
  return Math.max(0, Math.min(1,
    (MAP_DETAIL_START_HEIGHT - height) /
    (MAP_DETAIL_START_HEIGHT - MAP_DETAIL_FULL_HEIGHT),
  ))
}
