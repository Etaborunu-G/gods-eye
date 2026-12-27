import {
  Cartesian2,
  Cartesian3,
  Color,
  CustomDataSource,
  DistanceDisplayCondition,
  HeightReference,
  HorizontalOrigin,
  LabelStyle,
  PolylineDashMaterialProperty,
} from 'cesium'
import { boundaries, cities, countries } from './geographyData'
import { administrativeBoundaries } from './administrativeBoundaries'

// More labels become visible as the camera approaches. These are distances
// from each label, not fixed screen coordinates, so the globe can rotate freely.
const COUNTRY_DISTANCE = [8_000_000, 8_000_000, 8_000_000, 7_000_000, 4_000_000, 2_500_000, 1_400_000, 600_000]
const CITY_DISTANCE = [5_000_000, 3_200_000, 2_000_000, 1_300_000, 750_000, 500_000, 500_000, 400_000, 350_000]

export function createGeographyLayer(): CustomDataSource {
  const geography = new CustomDataSource('Natural Earth map details')
  const entities = geography.entities
  const borderColor = Color.fromBytes(208, 222, 237, 191)
  const uncertainColor = Color.fromBytes(230, 205, 160, 166)
  const textColor = Color.fromBytes(242, 245, 248)
  const cityColor = Color.fromBytes(196, 223, 243)
  const outline = Color.fromBytes(17, 25, 35)

  // Only land boundaries, not polygon fills or coastlines. Uncertain and
  // disputed boundaries use a distinct dashed treatment rather than a claim.
  for (const [index, [uncertain, coordinates]] of boundaries.entries()) {
    entities.add({
      id: `boundary-${index}`,
      polyline: {
        positions: Cartesian3.fromDegreesArray(coordinates),
        width: 1.3,
        clampToGround: true,
        material: uncertain
          ? new PolylineDashMaterialProperty({ color: uncertainColor, dashLength: 12 })
          : borderColor,
      },
    })
  }

  // First-order regional boundaries are thinner and only visible closer
  // to the surface. This fallback does not claim worldwide admin-1 coverage.
  const regionColor = Color.fromBytes(208, 222, 237, 135)
  for (const [index, [, coordinates]] of administrativeBoundaries.entries()) {
    entities.add({
      id: `admin1-${index}`,
      polyline: {
        positions: Cartesian3.fromDegreesArray(coordinates),
        width: 1,
        clampToGround: true,
        material: regionColor,
        distanceDisplayCondition: new DistanceDisplayCondition(0, 1_800_000),
      },
    })
  }

  for (const [index, [name, rank, longitude, latitude]] of countries.entries()) {
    entities.add({
      id: `country-${index}`,
      name,
      position: Cartesian3.fromDegrees(longitude, latitude),
      label: {
        text: name.toUpperCase(),
        font: '600 12px system-ui, sans-serif',
        style: LabelStyle.FILL_AND_OUTLINE,
        fillColor: textColor,
        outlineColor: outline,
        outlineWidth: 2,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        distanceDisplayCondition: new DistanceDisplayCondition(0, COUNTRY_DISTANCE[rank]),
      },
    })
  }

  for (const [index, [name, rank, longitude, latitude]] of cities.entries()) {
    const distance = new DistanceDisplayCondition(0, CITY_DISTANCE[rank])
    entities.add({
      id: `city-${index}`,
      name,
      position: Cartesian3.fromDegrees(longitude, latitude),
      point: {
        pixelSize: 4,
        color: cityColor,
        outlineColor: outline,
        outlineWidth: 1,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        distanceDisplayCondition: distance,
      },
      label: {
        text: name,
        font: '12px system-ui, sans-serif',
        style: LabelStyle.FILL_AND_OUTLINE,
        fillColor: cityColor,
        outlineColor: outline,
        outlineWidth: 2,
        horizontalOrigin: HorizontalOrigin.LEFT,
        pixelOffset: new Cartesian2(7, -2),
        heightReference: HeightReference.CLAMP_TO_GROUND,
        distanceDisplayCondition: distance,
      },
    })
  }
  return geography
}
