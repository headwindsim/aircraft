# folder structure
set(OUTPUT_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/../../../build-a338x/out/headwindsim-aircraft-a330-800/SimObjects/Airplanes/Headwind_A330_800/panel)

# add compiler definitions
add_definitions(-DA32NX)

add_subdirectory(extra-backend-a339x)
add_subdirectory(fadec_a339x)

# these are only here to allow CMake compatible IDEs (JetBrains' Clion for example) to show systax
# highlighting and allow code navigation
if (WIN32)
    add_subdirectory(fbw_a330)
endif ()