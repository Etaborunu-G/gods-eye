import { Cartesian3, EntityCollection, JulianDate } from "cesium";
import { describe, expect, it } from "vitest";
import { TrackingLayer } from "./trackingLayer";
import type { Telemetry } from "../../telemetry/model";

const record: Telemetry = {
  object_id: "SAT-001", object_type: "satellite", timestamp: "2026-12-29T12:00:00Z",
  latitude: 43, longitude: -79, altitude_m: 550_000, speed_mps: 7600, heading_deg: 90,
};

describe("Tracking entities", () => {
  it("creates correctly positioned markers and updates them without duplication", () => {
    const entities = new EntityCollection();
    const layer = new TrackingLayer(entities);
    layer.sync([record]);
    const entity = entities.getById("telemetry:SAT-001")!;
    const now = JulianDate.now();
    expect(entity.position?.getValue(now)).toEqual(Cartesian3.fromDegrees(-79, 43, 550_000));
    expect(entity.name).toContain("simulated/test");
    layer.sync([{...record, latitude: 44}]);
    expect(entities.getById("telemetry:SAT-001")).toBe(entity);
    expect(entity.position?.getValue(now)).toEqual(Cartesian3.fromDegrees(-79, 44, 550_000));
    expect(entities.values).toHaveLength(1);
    expect(layer.count).toBe(1);
  });
  it("removes superseded/hidden objects but never touches unrelated entities", () => {
    const entities = new EntityCollection();
    const layer = new TrackingLayer(entities);
    entities.add({id: "unrelated"});
    layer.sync([record]);
    layer.sync([{...record, object_id: "AIR-001", object_type: "aircraft"}]);
    expect(entities.getById("telemetry:SAT-001")).toBeUndefined();
    expect(entities.getById("telemetry:AIR-001")).toBeDefined();
    layer.clear();
    expect(entities.values.map(entity => entity.id)).toEqual(["unrelated"]);
    expect(layer.count).toBe(0);
  });
});
