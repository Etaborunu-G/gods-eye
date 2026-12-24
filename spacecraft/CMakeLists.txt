
cmake_minimum_required(VERSION 3.20)

project(GodsEyeSimulator
    VERSION 0.0.1
    DESCRIPTION "God's Eye Telemetry Simulator"
    LANGUAGES CXX
)

# C++ language configuration
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Simulator core library
find_package(nlohmann_json CONFIG REQUIRED)
add_library(simulator_core
    src/telemetry.cpp
    src/simulator.cpp
    src/config.cpp
    src/protocol.cpp
)

target_include_directories(simulator_core PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

target_link_libraries(simulator_core PRIVATE
    nlohmann_json::nlohmann_json
)

# Compiler warnings
if(MSVC)
    target_compile_options(simulator_core PRIVATE /W4)
else()
    target_compile_options(simulator_core PRIVATE
        -Wall
        -Wextra
        -Wpedantic
    )
endif()

# Simulator executable
add_executable(gods_eye_simulator
    src/main.cpp
)

target_link_libraries(gods_eye_simulator PRIVATE
    simulator_core
)

# Automated testing
include(CTest)

if(BUILD_TESTING)
    add_executable(test_telemetry
        tests/test_telemetry.cpp
    )

    target_link_libraries(test_telemetry PRIVATE
        simulator_core
    )

    add_test(NAME TelemetryTests COMMAND test_telemetry)

    add_executable(test_simulator
        tests/test_simulator.cpp
    )

    target_link_libraries(test_simulator PRIVATE
        simulator_core
    )

    add_test(NAME SimulatorTests COMMAND test_simulator)

    add_executable(test_protocol
    tests/test_protocol.cpp
    )

    target_link_libraries(test_protocol
    PRIVATE
        simulator_core
        nlohmann_json::nlohmann_json
    )

    target_compile_definitions(test_protocol
        PRIVATE
            TELEMETRY_VECTOR_PATH="${CMAKE_CURRENT_SOURCE_DIR}/../protocol/test_vectors/telemetry_v1.json"
    )

    add_test(
        NAME ProtocolTests
        COMMAND test_protocol
    )
endif()
