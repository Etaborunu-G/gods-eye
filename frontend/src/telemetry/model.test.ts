import { describe, expect, it } from "vitest";
import { parseSnapshot, visibleTelemetry, type Telemetry } from "./model";

export const now = Date.parse("2026-12-29T12:00:00Z");
const sample: Telemetry = {
  object_id: "SAT-001", object_type: "satellite",
  timestamp: new Date(now).toISOString(),
  latitude: 43, longitude: -79, altitude_m: 550_000,
  speed_mps: 7600, heading_deg: 90,
};

describe("Telemetry validation and filtering", () => {
  it("accepts an authoritative snapshot, including an empty one", () => {
    expect(parseSnapshot({type: "snapshot", records: [sample]})).toEqual([sample]);
    expect(parseSnapshot({type: "snapshot", records: []})).toEqual([]);
  });
  it.each([
    {latitude: 91}, {longitude: -181}, {altitude_m: Infinity},
    {speed_mps: -1}, {heading_deg: 360}, {object_type: "unknown"},
    {timestamp: "2026-12-29T12:00:00"}, {timestamp: "invalid"},
    {object_id: " "},
  ])("rejects invalid data %o", change => {
    expect(parseSnapshot({type: "snapshot", records: [{...sample, ...change}]})).toBeNull();
  });
  it("rejects duplicate IDs and malformed messages", () => {
    expect(parseSnapshot({type: "snapshot", records: [sample, sample]})).toBeNull();
    expect(parseSnapshot({type: "update", records: [sample]})).toBeNull();
    expect(parseSnapshot(null)).toBeNull();
  });
  it("filters by mode, hides stale/future records and preserves neutral Explore", () => {
    const air = {...sample, object_id: "AIR-001", object_type: "aircraft"} as const;
    const ship = {...sample, object_id: "SHP-001", object_type: "ship"} as const;
    const stale = {...sample, object_id: "SAT-002", timestamp: new Date(now - 15_001).toISOString()};
    const future = {...sample, object_id: "SAT-003", timestamp: new Date(now + 5_001).toISOString()};
    const records = [sample, air, ship, stale, future];
    expect(visibleTelemetry(records, "Explore", now)).toEqual([]);
    expect(visibleTelemetry(records, "Space", now)).toEqual([sample]);
    expect(visibleTelemetry(records, "Flights", now)).toEqual([air]);
    expect(visibleTelemetry(records, "Marine", now)).toEqual([ship]);
    expect(visibleTelemetry(records, "Space", now + 25_000)).toEqual([]);
  });
});
