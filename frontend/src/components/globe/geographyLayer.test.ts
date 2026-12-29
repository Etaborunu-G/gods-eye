import { describe, expect, it } from 'vitest'
import { JulianDate, PolylineDashMaterialProperty } from 'cesium'
import { boundaries, cities, countries } from './geographyData'
import { createGeographyLayer } from './geographyLayer'
import { administrativeBoundaries } from './administrativeBoundaries'
import { mapDetailOpacity } from './mapDetailVisibility'

describe('Natural Earth map details', () => {
  it('fades map details at orbital distances without changing the base map', () => {
    expect(mapDetailOpacity(24_000_000)).toBe(0)
    expect(mapDetailOpacity(9_000_000)).toBeCloseTo(0.5)
    expect(mapDetailOpacity(6_000_000)).toBe(1)
    expect(mapDetailOpacity(300_000)).toBe(1)
  })
  it('contains valid worldwide boundaries and named places', () => {
    expect(boundaries.length).toBeGreaterThan(300)
    expect(countries.length).toBeGreaterThan(170)
    expect(cities.length).toBeGreaterThan(240)
    expect(cities.some(([name]) => name === 'Toronto')).toBe(true)
    for (const [, coordinates] of boundaries) {
      expect(coordinates.length).toBeGreaterThanOrEqual(4)
      expect(coordinates.length % 2).toBe(0)
      for (let i = 0; i < coordinates.length; i += 2) {
        expect(Math.abs(coordinates[i])).toBeLessThanOrEqual(180)
        expect(Math.abs(coordinates[i + 1])).toBeLessThanOrEqual(90)
      }
    }
    for (const [name, rank, lon, lat] of [...countries, ...cities]) {
      expect(name.length).toBeGreaterThan(0)
      expect(rank).toBeGreaterThanOrEqual(0)
      expect(rank).toBeLessThanOrEqual(8)
      expect(Math.abs(lon)).toBeLessThanOrEqual(180)
      expect(Math.abs(lat)).toBeLessThanOrEqual(90)
    }
  })

  it('creates exactly one entity per source record in each geographic category', () => {
    const layer = createGeographyLayer()
    const sources = [
      { prefix: 'boundary-', records: boundaries },
      { prefix: 'admin1-', records: administrativeBoundaries },
      { prefix: 'country-', records: countries },
      { prefix: 'city-', records: cities },
    ]

    // Check each source separately: adding regional boundaries must not hide
    // a missing country, city, or international boundary in the total count.
    for (const { prefix, records } of sources) {
      const actualIds = layer.entities.values
        .filter(entity => entity.id.startsWith(prefix))
        .map(entity => entity.id)
      const expectedIds = records.map((_, index) => `${prefix}${index}`)
      expect(new Set(actualIds)).toEqual(new Set(expectedIds))
    }
    expect(layer.entities.values.length).toBe(
      sources.reduce((count, { records }) => count + records.length, 0),
    )
  })

  it('builds ground-clamped boundaries and separate city and country entities', () => {
    const layer = createGeographyLayer()
    const now = JulianDate.now()
    const border = layer.entities.getById('boundary-0')
    expect(border?.polyline?.clampToGround?.getValue(now)).toBe(true)
    const adminBoundary = layer.entities.getById('admin1-0')
    expect(adminBoundary?.polyline?.clampToGround?.getValue(now)).toBe(true)
    expect(adminBoundary?.polyline?.distanceDisplayCondition?.getValue(now).far).toBe(1_800_000)
    expect(administrativeBoundaries.some(([country]) => country === 'Canada')).toBe(true)
    const disputedIndex = boundaries.findIndex(([uncertain]) => uncertain)
    expect(layer.entities.getById(`boundary-${disputedIndex}`)?.polyline?.material)
      .toBeInstanceOf(PolylineDashMaterialProperty)
    const city = layer.entities.values.find(entity => entity.name === 'Toronto')
    expect(city?.label?.text?.getValue(now)).toBe('Toronto')
    expect(city?.point?.pixelSize?.getValue(now)).toBe(4)
    const country = layer.entities.values.find(entity => entity.name === 'Canada')
    expect(country?.label?.text?.getValue(now)).toBe('CANADA')
    expect(country?.label?.distanceDisplayCondition?.getValue(now).far)
      .toBeGreaterThan(city?.label?.distanceDisplayCondition?.getValue(now).far)
  })
})
