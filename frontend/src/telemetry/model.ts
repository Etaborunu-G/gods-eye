export type ObjectType = "satellite" | "aircraft" | "ship";
export type OperationalMode = "Explore" | "Space" | "Flights" | "Marine";

export interface Telemetry {
  object_id: string;
  object_type: ObjectType;
  timestamp: string;
  latitude: number;
  longitude: number;
  altitude_m: number;
  speed_mps: number;
  heading_deg: number;
}

export const MAX_RECORDS = 10_000;
export const FRESHNESS_MS = 15_000;
const FUTURE_TOLERANCE_MS = 5_000;

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isTelemetry(value: unknown): value is Telemetry {
  if (!value || typeof value !== "object") return false;
  const t = value as Record<string, unknown>;
  return typeof t.object_id === "string" && t.object_id.trim().length > 0 &&
    t.object_id.length <= 128 &&
    (t.object_type === "satellite" || t.object_type === "aircraft" || t.object_type === "ship") &&
    typeof t.timestamp === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(t.timestamp) &&
    Number.isFinite(Date.parse(t.timestamp)) &&
    finite(t.latitude) && t.latitude >= -90 && t.latitude <= 90 &&
    finite(t.longitude) && t.longitude >= -180 && t.longitude <= 180 &&
    finite(t.altitude_m) && finite(t.speed_mps) && t.speed_mps >= 0 &&
    finite(t.heading_deg) && t.heading_deg >= 0 && t.heading_deg < 360;
}

export function parseRecords(value: unknown): Telemetry[] | null {
  if (!Array.isArray(value) || value.length > MAX_RECORDS || !value.every(isTelemetry)) {
    return null;
  }
  if (new Set(value.map(record => record.object_id)).size !== value.length) return null;
  return value;
}

export function parseSnapshot(value: unknown): Telemetry[] | null {
  if (!value || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  return message.type === "snapshot" ? parseRecords(message.records) : null;
}

const types: Record<Exclude<OperationalMode, "Explore">, ObjectType> = {
  Space: "satellite",
  Flights: "aircraft",
  Marine: "ship",
};

const NO_TRACKING_RECORDS: readonly Telemetry[] = [];

export function visibleTelemetry(records: readonly Telemetry[], mode: OperationalMode, now: number): readonly Telemetry[] {
  if (mode === "Explore") return NO_TRACKING_RECORDS;
  return records.filter(record => {
    const age = now - Date.parse(record.timestamp);
    return record.object_type === types[mode] &&
      age <= FRESHNESS_MS && age >= -FUTURE_TOLERANCE_MS;
  });
}
