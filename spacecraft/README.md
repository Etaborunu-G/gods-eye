
# God's Eye — Telemetry Simulator

A cross-platform C++20 telemetry simulation engine for
the God's Eye situational awareness platform.

## Overview

The simulator generates synthetic telemetry for satellites,
aircraft, and maritime vessels. It continuously updates
their geographic positions using spherical trigonometry.

## Features

- Satellite, aircraft, and ship simulation
- Configurable object counts and update intervals
- Support for up to 10,000 simulated objects
- Reproducible pseudorandom object generation
- Geographic movement calculations
- UTC timestamps
- Telemetry and configuration validation
- Cross-platform Windows and Linux support
- Automated testing with CTest
- Continuous integration with GitHub Actions

## Technology Stack

- C++20
- GCC
- CMake
- Ninja
- nlohmann/json
- CTest
- GitHub Actions

## Project Structure

    spacecraft/
    ├── include/
    │   ├── telemetry.hpp
    │   ├── simulator.hpp
    │   └── config.hpp
    ├── src/
    │   ├── main.cpp
    │   ├── telemetry.cpp
    │   ├── simulator.cpp
    │   └── config.cpp
    ├── config/
    │   └── simulation.json
    ├── tests/
    │   ├── test_telemetry.cpp
    │   └── test_simulator.cpp
    ├── CMakeLists.txt
    └── README.md

## Prerequisites

- C++20-compatible compiler
- CMake 3.20 or newer
- Ninja
- nlohmann/json

## Windows Setup

Install MSYS2 and open the UCRT64 terminal.

Install the required dependencies:

    pacman -S --needed mingw-w64-ucrt-x86_64-gcc \
        mingw-w64-ucrt-x86_64-cmake \
        mingw-w64-ucrt-x86_64-ninja \
        mingw-w64-ucrt-x86_64-nlohmann-json

Add the following directory to your Windows PATH:

    C:\msys64\ucrt64\bin

From the spacecraft directory, run:

    cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=g++ -DCMAKE_PREFIX_PATH=C:/msys64/ucrt64

    cmake --build build --parallel

Launch the simulator:

    .\build\gods_eye_simulator.exe

## Linux Setup

Install the required dependencies:

    sudo apt-get update
    sudo apt-get install -y g++ cmake ninja-build nlohmann-json3-dev

From the spacecraft directory, run:

    cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release

    cmake --build build --parallel

Launch the simulator:

    ./build/gods_eye_simulator

## Configuration

Simulation parameters are defined in
config/simulation.json.

    {
        "satellite_count": 10,
        "aircraft_count": 20,
        "ship_count": 15,
        "update_interval_ms": 1000,
        "random_seed": 42
    }

Configuration changes do not require recompilation.

| Parameter | Description |
|---|---|
| satellite_count | Number of simulated satellites |
| aircraft_count | Number of simulated aircraft |
| ship_count | Number of simulated ships |
| update_interval_ms | Time between updates in milliseconds |
| random_seed | Seed for pseudorandom object generation |

The combined object count must be between 1 and 10,000.
The update interval must be between 100 and 60,000 ms.

## Telemetry Model

| Field | Description |
|---|---|
| object_id | Unique object identifier |
| object_type | Satellite, aircraft, or ship |
| timestamp | ISO 8601 UTC timestamp |
| latitude | Latitude in degrees |
| longitude | Longitude in degrees |
| altitude_m | Altitude in metres |
| speed_mps | Speed in metres per second |
| heading_deg | Heading in degrees |

## Testing

Run all automated tests:

    ctest --test-dir build --output-on-failure

For detailed test output:

    ctest --test-dir build --verbose

Tests cover telemetry validation, object generation,
movement, reproducibility, configuration constraints,
and simulation of up to 10,000 objects.

## Continuous Integration

GitHub Actions automatically builds and tests the
simulator on Windows and Linux.

## Current Limitations

- Telemetry is synthetic.
- Satellite movement is not physically accurate orbital propagation.
- Ships are not restricted to navigable waters.
- Aircraft do not follow real flight routes.
- Speed, altitude, and heading remain constant.
- Telemetry is currently displayed in the terminal.
- Network transmission is not yet implemented.

## Roadmap

- Binary telemetry serialization
- Communication protocol
- Python backend integration
- Real-time frontend visualization
- Improved orbital and geographic movement models

Part of the God's Eye project.
