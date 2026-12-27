import { describe, expect, it } from 'vitest'
import { JulianDate, PolylineDashMaterialProperty } from 'cesium'
import { boundaries, cities, countries } from './geographyData'
import { createGeographyLayer } from './geographyLayer'

describe('Natural Earth map details', () => {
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

  it('builds ground-clamped boundaries and separate city and country entities', () => {
    const layer = createGeographyLayer()
    const now = JulianDate.now()
    expect(layer.entities.values.length).toBe(boundaries.length + cities.length + countries.length)
    const border = layer.entities.getById('boundary-0')
    expect(border?.polyline?.clampToGround?.getValue(now)).toBe(true)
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
