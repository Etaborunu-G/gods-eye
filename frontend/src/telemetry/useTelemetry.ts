import { useEffect, useState } from "react";
import { MAX_RECORDS, parseRecords, parseSnapshot, type Telemetry } from "./model";

export type ConnectionStatus = "connecting" | "online" | "reconnecting";
const HEARTBEAT_TIMEOUT_MS = 5_000;
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 15_000;
const REST_PAGE_SIZE = 1_000;

function endpoints(apiUrl: string) {
  const base = new URL(apiUrl.endsWith("/") ? apiUrl : apiUrl + "/");
  if (base.protocol !== "http:" && base.protocol !== "https:") {
    throw new Error("Telemetry API URL must use HTTP or HTTPS");
  }
  const rest = new URL("telemetry", base);
  const stream = new URL("telemetry/stream", base);
  stream.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  return { rest, stream };
}

async function fetchInitialSnapshot(rest: URL, signal: AbortSignal): Promise<Telemetry[]> {
  const records = new Map<string, Telemetry>();
  for (let offset = 0; offset < MAX_RECORDS; offset += REST_PAGE_SIZE) {
    const pageUrl = new URL(rest);
    pageUrl.searchParams.set("limit", String(REST_PAGE_SIZE));
    pageUrl.searchParams.set("offset", String(offset));
    const response = await fetch(pageUrl, { signal });
    if (!response.ok) throw new Error("Telemetry snapshot unavailable");
    const page = parseRecords(await response.json());
    if (!page || page.length > REST_PAGE_SIZE) throw new Error("Invalid telemetry snapshot");
    for (const record of page) records.set(record.object_id, record);
    if (page.length < REST_PAGE_SIZE) break;
  }
  return [...records.values()];
}

export function useTelemetry(apiUrl = import.meta.env.VITE_TELEMETRY_API_URL || "http://127.0.0.1:8000") {
  const [records, setRecords] = useState<Telemetry[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | undefined;
    let retryTimer: number | undefined;
    let heartbeatTimer: number | undefined;
    let retryDelay = FIRST_RETRY_MS;
    let receivedStream = false;
    const controller = new AbortController();
    setRecords([]);
    setStatus("connecting");

    let urls: ReturnType<typeof endpoints>;
    try {
      urls = endpoints(apiUrl);
    } catch {
      setStatus("reconnecting");
      return () => controller.abort();
    }

    // REST gives an initial state even if the stream is delayed. Once an
    // authoritative streamed snapshot arrives, REST must never overwrite it.
    void fetchInitialSnapshot(urls.rest, controller.signal).then(snapshot => {
      if (!disposed && !receivedStream) setRecords(snapshot);
    }).catch(() => { /* The stream may recover without REST. */ });

    function scheduleReconnect() {
      if (disposed || retryTimer !== undefined) return;
      setStatus("reconnecting");
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        connect();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
    }

    function closeSocket() {
      window.clearTimeout(heartbeatTimer);
      heartbeatTimer = undefined;
      const closing = socket;
      socket = undefined;
      if (!closing) return;
      closing.onmessage = closing.onclose = closing.onerror = null;
      if (closing.readyState < WebSocket.CLOSING) closing.close();
    }

    function disconnect(current: WebSocket) {
      if (disposed || socket !== current) return;
      closeSocket();
      scheduleReconnect();
    }

    function armWatchdog(current: WebSocket) {
      window.clearTimeout(heartbeatTimer);
      heartbeatTimer = window.setTimeout(() => disconnect(current), HEARTBEAT_TIMEOUT_MS);
    }

    function connect() {
      if (disposed) return;
      let current: WebSocket;
      try {
        current = new WebSocket(urls.stream);
      } catch {
        scheduleReconnect();
        return;
      }
      socket = current;
      armWatchdog(current);
      current.onmessage = event => {
        if (disposed || socket !== current || typeof event.data !== "string") return;
        let snapshot: Telemetry[] | null;
        try { snapshot = parseSnapshot(JSON.parse(event.data)); }
        catch { return; }
        if (!snapshot) return;
        receivedStream = true;
        controller.abort();
        // Replace instead of accumulating old or removed objects.
        setRecords(snapshot);
        setStatus("online");
        retryDelay = FIRST_RETRY_MS;
        armWatchdog(current);
      };
      current.onerror = current.onclose = () => disconnect(current);
    }

    connect();

    return () => {
      disposed = true;
      controller.abort();
      window.clearTimeout(retryTimer);
      closeSocket();
    };
  }, [apiUrl]);

  return { records, status };
}
