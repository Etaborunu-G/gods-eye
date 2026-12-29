# God's Eye

**Real-Time Earth & Near-Space Situational Awareness Platform**

God's Eye is an engineering-focused 3D Earth platform for visualizing real-time and predicted geospatial data across dedicated operational modes.

The platform combines real satellite tracking with a custom C++ spacecraft telemetry system, a Python/Linux ground station, real-time networking, and an interactive React/CesiumJS interface. Later milestones extend it to aircraft, marine traffic, environmental context, astronomical events, and historical replay.

## Planned modes

- **Explore** — general 3D Earth exploration.
- **Space** — real satellites, orbital paths, simulated missions, space weather, and astronomical events.
- **Flights** — aircraft tracking, airports, trails, and aviation context.
- **Marine** — vessel tracking, ports, routes, and marine context.

## Architecture

```text
Real-world feeds                      Simulated mission
      |                                      |
Python ingestion services              C++ spacecraft
      |                                      |
Normalization                    Binary telemetry over UDP/TCP
      |                                      |
      +------------ Python backend / ground station
                              |
                       FastAPI + WebSockets
                              |
                     React + TypeScript
                              |
                          CesiumJS
                              |
                           3D Earth
```

## Repository layout

```text
gods-eye/
├── .github/
├── frontend/
├── backend/
├── spacecraft/
├── protocol/
├── infrastructure/
├── docs/
├── scripts/
├── .env.example
├── .gitignore
└── README.md
```

## Technology direction

React, TypeScript, CesiumJS, Python, FastAPI, C++20/23, Boost.Asio, SGP4, PostgreSQL/PostGIS, Redis, Linux, WebSockets, GoogleTest, pytest, Vitest, GitHub Actions, and later Docker/Compose.

## Current milestone

**M0 — Foundation**

1. M0.1–M0.3: Repository, responsive frontend and FastAPI foundations.
2. M0.4: C++ telemetry generator (testing utility).
3. M0.5: Versioned UDP protocol and Python receiver.
4. M0.6: Cesium globe, REST/WebSocket connection and simulated-object visualization.
5. M0.7: Foundation release verification and `v0.0.1`.
6. M1: Complete Earth exploration, including coordinate HUD and mobile verification.

## Public repository security

This is a public repository. Real API keys, access tokens, passwords, private keys, certificates, database credentials, and other secrets must never be committed.

Local secrets belong in `.env`, which is ignored by Git. `.env.example` contains placeholders only. CI/deployment secrets belong in GitHub Secrets.

If a real secret is ever committed, it must be treated as compromised and rotated/revoked.

## Earth imagery and terrain

The globe enhances Cesium's bundled star map with a subtle procedural dust band
and softened stars, falling back to the original skybox if processing fails.
All four modes share camera-relative orbital directional lighting and atmospheric
shading, not a physically timed day/night or eclipse simulation. The terrain globe
responds directly to this light; photorealistic tiles use a material shader to
apply the same camera-relative orbital shadow without changing the tile data.
The shader gradually fades out at lower altitude to preserve close-up imagery.
Bundled NaturalEarthII imagery and ellipsoid terrain remain the no-token fallback.
For tracking, it upgrades to Sentinel-2 imagery (ion asset 3954) and
Cesium World Terrain independently. Bing imagery is not used because
the Cesium ion Bing terms restrict asset tracking.

Set `VITE_CESIUM_ION_TOKEN` in the ignored **root** `.env`. If the root file
does not exist, copy `.env.example` to `.env` first. Restart Vite after
editing it. Use a dedicated browser-safe Cesium ion token with only the
`assets:read` scope and appropriate asset and URL restrictions. Ensure
Sentinel-2 and World Terrain are accessible to the token. Vite embeds
`VITE_` variables in the client bundle; never put private-scope credentials
in them. Do not commit the real token.

### Optional photorealistic Explore

Explore may use Google Photorealistic 3D Tiles through the existing Cesium
ion account. Before enabling it, confirm access to the asset in ion's Asset
Depot / My Assets and the available quota and terms of your existing plan.
Add the asset to the token's permitted assets if it is restricted.

Set `VITE_ENABLE_PHOTOREALISTIC_3D=true` in the root `.env` and restart
Vite. No separate Google API key or paid subscription is required by the
implementation. Availability and plan limits are account-dependent; do not
enable paid services without approval.

Explore uses the photorealistic tileset continuously at all camera altitudes
once it loads. There is no zoom-triggered basemap switch. The Google Maps
2D Labels Only asset (ion asset **3830185**) is draped directly onto Google's
3D tiles so labels and boundaries follow the rendered surface. Add the asset
to My Assets and to the existing restricted token's permitted assets.
The asset uses the existing Global Imagery quota, so verify availability
and usage limits before enabling the photorealistic option.

Map details are hidden above 12,000 km altitude and fade to full opacity
by 6,000 km. These thresholds affect only the overlay, never the base
surface. The Google provider controls which country, regional and local
map details are available at each tile zoom level. If the labels asset
cannot initialize, the photorealistic surface remains visible without
labels. No separate Google API key or new paid service is enabled.

The credential-free terrain fallback retains Natural Earth v5.1.2
country/territory names, cities, and simplified international boundaries.
It also includes simplified 1:50m admin-1 boundaries for nine countries
(Brazil, Australia, the US, Canada, Russia, India, China, Indonesia and
South Africa) at closer distances. These overview vectors are public domain
and are not authoritative political or navigational data:
https://www.naturalearthdata.com/about/terms-of-use/.

The Google surface and the independent terrain/map overlay are never
displayed together. Switching to Space, Flights or Marine hides the
Google tiles and map labels before displaying the tracking globe.
Explore must never show tracked-object overlays. Preserve provider
attribution, keep non-Google geocoding disabled, and use this visualization
for Earth exploration, not safety-critical operations.

If a provider cannot initialize, the applicable bundled imagery/ellipsoid
or tracking-globe fallback remains available. The globe's
`data-imagery-source`, `data-terrain-source`, `data-rendering-mode`,
`data-sky-style` and `data-map-details` attributes indicate initialized providers and the selected render surface,
not whether every tile loaded successfully.

Validate with `npm run test` and `npm run build` from `frontend/`, then
`npm run dev`. In Explore, zoom from orbit toward a city with Google 3D coverage. Verify that the
base tileset remains unchanged while the labels fade in and regional detail increases.
Switch into each tracking mode and check that Google geometry and labels disappear.
Repeat without the token or opt-in flag to verify the fallbacks.

Provider reference: [Cesium content usage and attribution guide](https://cesium.com/learn/ion/content-usage-and-attribution-guide/)
and [Cesium ion plan quotas](https://cesium.com/platform/cesium-ion/pricing).

### Map-center coordinate HUD

LAT and LON show the WGS84 latitude and longitude beneath the center of
the viewport, in signed decimal degrees (four decimal places). They update
while navigating or resizing the globe in all four modes. This is an
ellipsoid reference point, not a terrain elevation, GPS location or
tracked-object position. When the center ray misses Earth, both fields
return to their unavailable placeholders.

## Status

God's Eye is in its foundation stage. The local prototype displays synthetic
telemetry, not actual satellite positions, flight traffic or vessel locations.
Real-world tracking and the dedicated spacecraft simulator are later milestones.


## Telemetry Pipeline

God's Eye includes a functional cross-language
telemetry pipeline connecting a C++20 simulator
to a Python FastAPI backend and React/Cesium globe.

The simulator generates satellite, aircraft,
and maritime telemetry and transmits it using
a custom versioned binary protocol over UDP.

### Current Capabilities

- 45 simulated objects by default.
- Configurable simulation capacity.
- Binary serialization and deserialization.
- Cross-language protocol interoperability.
- UDP transmission and reception.
- Timestamp-based telemetry consistency.
- Thread-safe in-memory telemetry storage.
- REST API retrieval and filtering.
- Read-only WebSocket snapshots at one-second intervals.
- Automatic reconnection, validation and 15-second stale-object expiry in React.
- Mode-specific moving Cesium markers (Explore remains neutral).
- Automated cross-language integration testing.

### Testing

- Python REST, WebSocket, UDP, protocol and cross-language tests.
- 4 C++ test suites.
- Frontend component and globe fallback tests.
- Automated GitHub Actions workflows.

For setup instructions, architecture details,
testing procedures and current limitations,
see the
[Telemetry Integration Guide](docs/telemetry-integration.md).

For binary packet specifications, see the
[Telemetry Protocol Specification](protocol/specification/telemetry-v1.md).
