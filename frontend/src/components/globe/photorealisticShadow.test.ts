import { Cartesian3 } from 'cesium'
import { describe, expect, it } from 'vitest'
import { createPhotorealisticShadow, orbitalShadowStrength, updatePhotorealisticShadow } from './photorealisticShadow'

describe('photorealistic orbital shadow', () => {
  it('leaves close-range imagery unchanged and smoothly increases to orbital strength', () => {
    expect(orbitalShadowStrength(300_000)).toBe(0)
    expect(orbitalShadowStrength(1_000_000)).toBe(0)
    expect(orbitalShadowStrength(2_500_000)).toBe(0.5)
    expect(orbitalShadowStrength(4_000_000)).toBe(1)
    expect(orbitalShadowStrength(24_000_000)).toBe(1)
  })

  it('updates only the directional shadow uniforms on the existing material shader', () => {
    const shader = createPhotorealisticShadow()
    try {
      const direction = new Cartesian3(0.6, 0, -0.8)
      updatePhotorealisticShadow(shader, direction, 24_000_000)
      expect(shader.uniforms.u_orbitalLightDirection.value).toEqual(direction)
      expect(shader.uniforms.u_orbitalShadowStrength.value).toBe(1)
      updatePhotorealisticShadow(shader, direction, 300_000)
      expect(shader.uniforms.u_orbitalShadowStrength.value).toBe(0)
      expect(shader.fragmentShaderText).toContain('material.diffuse *=')
    } finally {
      shader.destroy()
    }
  })
})
