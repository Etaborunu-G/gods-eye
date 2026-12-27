import { Cartesian3, CustomShader, UniformType } from 'cesium'

// Match the existing terrain globe's orbital lighting fade. At close range,
// Google tiles retain their original baked lighting and color.
export function orbitalShadowStrength(height: number): number {
  const t = Math.max(0, Math.min(1, (height - 1_000_000) / 3_000_000))
  return t * t * (3 - 2 * t)
}

export function createPhotorealisticShadow(): CustomShader {
  // Modify only the displayed diffuse color, not the tiles, their geometry,
  // texture sources, alpha, label configuration, attribution, or level-of-detail settings.
  return new CustomShader({
    uniforms: {
      u_orbitalLightDirection: {
        type: UniformType.VEC3,
        value: new Cartesian3(0, 0, -1),
      },
      u_orbitalShadowStrength: {
        type: UniformType.FLOAT,
        value: 0,
      },
    },
    fragmentShaderText: `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  // Approximate the outward WGS84 ellipsoid normal from the Earth-fixed
  // fragment position. This is smooth across terrain mesh seams.
  vec3 normal = normalize(fsInput.attributes.positionWC * vec3(1.0, 1.0, 1.0067395));
  float sun = dot(normal, -u_orbitalLightDirection);
  float daylight = smoothstep(-0.12, 0.32, sun);
  float shade = mix(0.055, 1.0, daylight);
  material.diffuse *= mix(1.0, shade, u_orbitalShadowStrength);
}
    `,
  })
}

export function updatePhotorealisticShadow(
  shader: CustomShader,
  direction: Cartesian3,
  height: number,
): void {
  shader.setUniform('u_orbitalLightDirection', direction)
  shader.setUniform('u_orbitalShadowStrength', orbitalShadowStrength(height))
}
