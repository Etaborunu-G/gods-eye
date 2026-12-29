import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTelemetry } from "./useTelemetry";
import type { Telemetry } from "./model";

class Socket {
  static CLOSING = 2;
  static instances: Socket[] = [];
  readyState = 1;
  onmessage: ((event: {data: string}) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn(() => {this.readyState = 3;});
  constructor(public url: URL) {Socket.instances.push(this);}
  message(value: unknown) {this.onmessage?.({data: JSON.stringify(value)});}
}
const record: Telemetry = {
  object_id: "SAT-001", object_type: "satellite",
  timestamp: "2026-12-29T12:00:00Z",
  latitude: 43, longitude: -79, altitude_m: 550_000,
  speed_mps: 7600, heading_deg: 90,
};
const packet = (records: Telemetry[]) => ({type: "snapshot", records});
const response = (records: Telemetry[]) => ({ok: true, json: async () => records});
const flush = async () => { await act(async () => { await Promise.resolve(); }); };

beforeEach(() => {
  vi.useFakeTimers();
  Socket.instances = [];
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal("fetch", vi.fn(async () => response([])));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Telemetry client lifecycle", () => {
  it("loads REST then replaces the initial snapshot with a live full snapshot", async () => {
    vi.mocked(fetch).mockResolvedValue(response([record]) as unknown as Response);
    const {result} = renderHook(() => useTelemetry());
    await flush();
    expect(result.current.records).toEqual([record]);
    expect(result.current.status).toBe("connecting");
    const changed = {...record, latitude: 44};
    act(() => Socket.instances[0].message(packet([changed])));
    expect(result.current).toEqual({records: [changed], status: "online"});
    act(() => Socket.instances[0].message(packet([])));
    expect(result.current.records).toEqual([]);
  });
  it("ignores a delayed REST response after the first stream snapshot", async () => {
    let resolve!: (r: Response) => void;
    vi.mocked(fetch).mockReturnValue(new Promise(r => {resolve = r;}));
    const {result} = renderHook(() => useTelemetry("https://example.test/api/"));
    expect(Socket.instances[0].url.toString()).toBe("wss://example.test/api/telemetry/stream");
    const updated = {...record, longitude: -78};
    act(() => Socket.instances[0].message(packet([updated])));
    await act(async () => resolve(response([record]) as unknown as Response));
    expect(result.current.records).toEqual([updated]);
  });
  it("ignores invalid messages and reconnects if valid heartbeats stop", () => {
    const {result} = renderHook(() => useTelemetry());
    const first = Socket.instances[0];
    act(() => first.message(packet([record])));
    act(() => first.message({type: "snapshot", records: [{...record, latitude: 100}]}));
    expect(result.current.records).toEqual([record]);
    act(() => vi.advanceTimersByTime(5_000));
    expect(result.current.status).toBe("reconnecting");
    expect(first.close).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(1_000));
    expect(Socket.instances).toHaveLength(2);
    act(() => Socket.instances[1].message(packet([])));
    expect(result.current).toEqual({records: [], status: "online"});
  });
  it("backs off after disconnect and cancels pending reconnect on unmount", () => {
    const {result, unmount} = renderHook(() => useTelemetry());
    act(() => Socket.instances[0].onclose?.());
    expect(result.current.status).toBe("reconnecting");
    act(() => vi.advanceTimersByTime(1000));
    act(() => Socket.instances[1].onerror?.());
    act(() => vi.advanceTimersByTime(1999));
    expect(Socket.instances).toHaveLength(2);
    unmount();
    act(() => vi.advanceTimersByTime(20_000));
    expect(Socket.instances).toHaveLength(2);
  });
  it("aborts REST and closes the active socket on unmount", () => {
    const {unmount} = renderHook(() => useTelemetry());
    const signal = vi.mocked(fetch).mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    const socket = Socket.instances[0];
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(socket.close).toHaveBeenCalledOnce();
    expect(socket.onmessage).toBeNull();
    act(() => vi.advanceTimersByTime(20_000));
    expect(Socket.instances).toHaveLength(1);
  });
});
