import { Cartesian3, Color, ConstantPositionProperty, type Entity, type EntityCollection } from "cesium";
import type { ObjectType, Telemetry } from "../../telemetry/model";

const markerColor: Record<ObjectType, Color> = {
  satellite: Color.fromCssColorString("#61c9ff"),
  aircraft: Color.fromCssColorString("#ffd17a"),
  ship: Color.fromCssColorString("#52deab"),
};

// Own only telemetry entities. Imagery, terrain, geographic labels and the
// existing sky/shader configuration are completely independent.
export class TrackingLayer {
  private readonly entities = new Map<string, Entity>();

  constructor(private readonly collection: EntityCollection) {}

  get count() { return this.entities.size; }

  sync(records: readonly Telemetry[]) {
    let changed = false;
    const wanted = new Set(records.map(record => record.object_id));
    for (const [id, entity] of this.entities) {
      if (!wanted.has(id)) {
        this.collection.remove(entity);
        this.entities.delete(id);
        changed = true;
      }
    }

    for (const record of records) {
      const position = Cartesian3.fromDegrees(
        record.longitude, record.latitude, record.altitude_m,
      );
      const existing = this.entities.get(record.object_id);
      if (existing) {
        // Reuse the same entity and position property on subsequent updates.
        const property = existing.position as ConstantPositionProperty;
        if (!Cartesian3.equals(property.getValue(), position)) {
          property.setValue(position);
          changed = true;
        }
      } else {
        const entity = this.collection.add({
          id: "telemetry:" + record.object_id,
          name: record.object_id + " (simulated/test)",
          position: new ConstantPositionProperty(position),
          point: {
            pixelSize: 8,
            color: markerColor[record.object_type],
            outlineColor: Color.BLACK,
            outlineWidth: 1,
          },
        });
        this.entities.set(record.object_id, entity);
        changed = true;
      }
    }
    return changed;
  }

  clear() {
    for (const entity of this.entities.values()) this.collection.remove(entity);
    this.entities.clear();
  }
}
