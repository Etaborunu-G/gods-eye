
# M0.6 — System Integration Architecture

## Objective

Integrate the existing C++ simulator, Python
backend and React frontend into a functional
real-time geospatial visualization platform.

## Architecture

C++ Simulator
    |
Binary UDP Protocol
    |
Python Backend
    |
Telemetry Store
    |
REST API + WebSocket
    |
React Telemetry Service
    |
Shared Telemetry State
    |
CesiumJS Visualization

## Frontend Responsibilities

- Retrieve initial telemetry through REST.
- Receive live telemetry through WebSockets.
- Maintain the latest state of tracked objects.
- Render objects using geographic coordinates.
- Filter objects according to application mode.
- Display object details and connection status.
- Recover from temporary connection failures.

## Application Modes

| Mode | Visible Objects |
|---|---|
| Explore | All objects |
| Space | Satellites |
| Flights | Aircraft |
| Marine | Ships |

## Design Principles

- Separation of concerns.
- Single responsibility.
- Loose coupling.
- High cohesion.
- Reusable components.
- Unidirectional data flow.

## Quality Attributes

### Performance

Avoid unnecessary rendering and network requests.

### Reliability

Recover from temporary connection failures.

### Maintainability

Separate networking, state and visualization.

### Usability

Preserve the existing Liquid Glass interface
and responsive design.

### Scalability

Support increasing telemetry volumes without
requiring major architectural changes.

### Security

Retain local development restrictions.
Do not expose credentials in source control.

## Acceptance Criteria

- Interactive 3D Earth visualization.
- All 45 default simulated objects displayed.
- Continuous object position updates.
- Functional application mode filtering.
- Object selection and telemetry details.
- Backend connection status displayed.
- Automatic reconnection after interruption.
- Responsive desktop and mobile interface.
- Automated integration tests.
- Successful GitHub Actions checks.

## Scope Limitations

M0.6 uses simulated telemetry.

Real-world data providers, persistent storage,
advanced orbital mechanics and production
deployment are outside this milestone.
