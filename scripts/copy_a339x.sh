#!/bin/bash

set -ex

df -h

#remove directory if it exist
rm -rf ./build-common

# copy from FBW COMMON source and HDW COMMON into one src
cp -ra ./flybywire/fbw-common/. ./build-common
cp -ra ./hdw-common/. ./build-common
cp -ra ./hdw-a339x-common/. ./build-common
node ./scripts/a339x-takeoff-localization.js
# Windows checkouts can have CRLF. Normalize only the generated files targeted by the LF patch.
sed -i 's/\r$//' \
  build-common/src/systems/instruments/src/EFB/Performance/Widgets/TakeoffWidget.tsx \
  build-common/src/systems/instruments/src/EFB/Store/features/performance.ts \
  build-common/src/systems/shared/src/UniversalConfigProvider.ts \
  build-common/src/systems/instruments/src/EFB/Performance/Widgets/LandingWidget.tsx \
  build-common/src/systems/instruments/src/EFB/Performance/Data/Runways.ts \
  build-common/src/systems/shared/src/performance/landing.ts \
  build-common/src/systems/shared/src/performance/takeoff.ts
git apply --directory=build-common ./scripts/a339x-takeoff-page.patch
git apply --directory=build-common ./scripts/a339x-wv920.patch
git apply --directory=build-common ./scripts/a339x-landing.patch

#remove directory if it exist (with --keep-out only the sources, the finished package stays)
if [ "$1" == "--keep-out" ]; then
  rm -rf ./build-a339x/src
else
  rm -rf ./build-a339x
fi

# create directory
mkdir -p ./build-a339x/src
mkdir -p ./build-a339x/out

# copy from FBW A32NX source and A339X into one src
cp -ra ./flybywire/fbw-a32nx/src/behavior/. ./build-a339x/src/behavior
cp -ra ./flybywire/fbw-a32nx/src/fonts/. ./build-a339x/src/fonts
cp -ra ./flybywire/fbw-a32nx/src/localization/. ./build-a339x/src/localization
cp -ra ./flybywire/fbw-a32nx/src/systems/. ./build-a339x/src/systems
cp -ra ./flybywire/fbw-a32nx/src/wasm/. ./build-a339x/src/wasm

cp -ra ./hdw-a339x/.env ./build-a339x/.env
cp -ra ./hdw-a339x/mach.config.js ./build-a339x/mach.config.js

cp -ra ./hdw-a339x/src/behavior/. ./build-a339x/src/behavior
cp -ra ./hdw-a339x/src/localization/. ./build-a339x/src/localization
cp -ra ./hdw-a339x/src/model/. ./build-a339x/src/model
cp -ra ./hdw-a339x/src/systems/. ./build-a339x/src/systems
cp -ra ./hdw-a339x/src/wasm/. ./build-a339x/src/wasm

mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900-lock-highlight

mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/CSS
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Fonts
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Images
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/JS
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VCockpit/Instruments/Airliners
#mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VCockpit/Instruments/NavSystems
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VLivery/Liveries/Printer
mkdir -p ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VLivery/Liveries/Registration

cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/CSS/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/CSS/A339X
cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Fonts/fbw-a32nx/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Fonts/A339X
cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Images/fbw-a32nx/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Images/A339X
cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/JS/fbw-a32nx/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/JS/A339X
#cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Pages/A32NX_Core ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/A339X_Core
#cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Pages/A32NX_Utils ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/A339X_Utils
cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Pages/VCockpit/Instruments/Airliners/FlyByWire_A320_Neo/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VCockpit/Instruments/Airliners/Headwind_A339X
#cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Pages/VCockpit/Instruments/NavSystems/A320_Neo ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VCockpit/Instruments/NavSystems/A339X
cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Pages/VLivery/Liveries/A32NX_Registration/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VLivery/Liveries/Registration/A339X
cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui/Pages/VLivery/Liveries/A32NX_Printer/. ./build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VLivery/Liveries/Printer/A339X

# remove fbw submodule

# copy base of A339X to out
cp -ra ./hdw-a339x/src/base/headwindsim-aircraft-a330-900/. ./build-a339x/out/headwindsim-aircraft-a330-900
cp -ra ./hdw-a339x/src/base/headwindsim-aircraft-a330-900-lock-highlight/. ./build-a339x/out/headwindsim-aircraft-a330-900-lock-highlight

# copy submodule large-files to build out folder
cp -ra ./large-files/hdw-a339x/src/base/headwindsim-aircraft-a330-900/. ./build-a339x/out/headwindsim-aircraft-a330-900

chmod +x ./build-a339x/src/wasm/fbw_a330/build.sh

##### ACJ330neo

# remove directory if it exist
#rm -rf ./build-a339x-acj

# create directory
#mkdir -p ./build-a339x-acj/src
#mkdir -p ./build-a339x-acj/src/wasm

# copy from FBW A32NX source and A339X into one src
#cp -ra ./build-a339x/src/wasm/. ./build-a339x-acj/src/wasm
#cp -ra ./build-a339x/.env ./build-a339x-acj/.env

#cp -ra ./hdw-a339x-acj/src/wasm/. ./build-a339x-acj/src/wasm

#cp -ra ./hdw-a339x-acj/mach.config.js ./build-a339x-acj/mach.config.js

# copy base of A339X to out
#cp -ra ./hdw-a339x-acj/src/base/headwindsim-aircraft-a330-900/. ./build-a339x/out/headwindsim-aircraft-a330-900

#cp -ra ./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/SimObjects/AirPlanes/FlyByWire_A320_NEO/sound/*.PC.PCK ./build-a339x/out/headwindsim-aircraft-a330-900/SimObjects/Airplanes/Headwind_ACJ330_900/sound

#chmod +x ./build-a339x-acj/src/wasm/fbw_a320/build.sh
#chmod +x ./build-a339x-acj/src/wasm/fadec_a320/build.sh
#chmod +x ./build-a339x-acj/src/wasm/flypad-backend/build.sh
