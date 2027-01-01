#!/bin/bash

set -e

# All aircraft in build order. Each one needs a scripts/copy_<name>.sh and an entry in igniter.config.mjs.
AIRCRAFT=("a339x" "a338x" "a333x" "su95x")

# store current file ownership
ORIGINAL_USER_ID=$(stat -c '%u' /external)
ORIGINAL_GROUP_ID=$(stat -c '%g' /external)

# set ownership to root to fix cargo/rust build (when run as github action)
if [ "${GITHUB_ACTIONS}" == "true" ]; then
  chown -R root:root /external
fi

cd /external

# Loop through the arguments
CLEAN="false"
previous=""
selected=()
args=()
for arg in "$@"; do
  # If the argument is "-clean", build from scratch
  if [ "$arg" = "-clean" ]; then
    CLEAN="true"
  else
    # A task filter that names an aircraft (e.g. -r "a339x") selects this aircraft
    if [ "$previous" = "-r" ] || [ "$previous" = "--regex" ]; then
      for name in "${AIRCRAFT[@]}"; do
        arg="${arg//${name^^}/${name}}"
        if [[ "$arg" == *"$name"* && " ${selected[*]} " != *" $name "* ]]; then
          selected+=("$name")
        fi
      done
    fi
    # Pass everything else on to igniter
    args+=("$arg")
  fi
  previous="$arg"
done

# Build all aircraft if none is selected
if [ ${#selected[@]} -eq 0 ]; then
  selected=("${AIRCRAFT[@]}")
fi

# build-common, Cargo.toml and CMakeLists.txt only ever hold one aircraft, so the aircraft are built one after another
for name in "${selected[@]}"; do
  echo "Building ${name}..."

  # Merge the FlyByWire and Headwind sources, but keep the finished package to only rebuild what has changed
  if [ "${CLEAN}" == "true" ]; then
    "./scripts/copy_${name}.sh"
  else
    "./scripts/copy_${name}.sh" --keep-out
  fi
  cp -f "Cargo-${name^^}.toml" Cargo.toml
  cp -f "CMakeLists-${name^^}.txt" CMakeLists.txt

  # The JS bundles use code from all over these two folders. One list of checksums tells igniter whether anything has changed,
  # so it does not have to read all files again for every bundle, which takes minutes on a mounted Windows drive.
  find "build-${name}/src/systems" build-common/src/systems -type f -print0 | xargs -0 -n 50 -P 8 sha1sum | sort -k 2 > "build-${name}/src/systems.sha1"

  # Cargo only compares file dates and would reuse the shared crate of the previous aircraft
  mkdir -p target
  if [ "$(cat target/.aircraft 2>/dev/null)" != "$name" ]; then
    rm -rf target/wasm32-wasip1/release/.fingerprint/systems-*
    echo "$name" > target/.aircraft
  fi

  # free disk space once the last aircraft is copied (when run as github action)
  if [ "${GITHUB_ACTIONS}" == "true" ] && [ "$name" == "${selected[-1]}" ]; then
    rm -rf /external/flybywire
  fi

  time npx igniter -r "^all:${name}:" "${args[@]}"
done

# free disk space for the following steps (when run as github action)
if [ "${GITHUB_ACTIONS}" == "true" ]; then
  for name in "${AIRCRAFT[@]}"; do
    rm -rf "/external/build-${name}/src" "/external/hdw-${name}/src"
  done
fi

# restore ownership (when run as github action)
if [ "${GITHUB_ACTIONS}" == "true" ]; then
  chown -R ${ORIGINAL_USER_ID}:${ORIGINAL_GROUP_ID} /external
fi
