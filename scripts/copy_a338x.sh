#!/bin/bash

set -ex

# The A338X is based on the A339X, like the A339X is based on the FBW A32NX (see hdw-a338x/README.md)

df -h

#remove directory if it exist
rm -rf ./build-common

# copy from FBW COMMON source and HDW COMMON into one src
cp -ra ./flybywire/fbw-common/. ./build-common
cp -ra ./hdw-common/. ./build-common
cp -ra ./hdw-a339x-common/. ./build-common
cp -ra ./hdw-a338x-common/. ./build-common

#remove directory if it exist (with --keep-out only the sources, the finished package stays)
if [ "$1" == "--keep-out" ]; then
  rm -rf ./build-a338x/src
else
  rm -rf ./build-a338x
fi

# create directory
mkdir -p ./build-a338x/src
mkdir -p ./build-a338x/out

# copy from FBW A32NX source, A339X and A338X into one src
cp -ra ./flybywire/fbw-a32nx/src/behavior/. ./build-a338x/src/behavior
cp -ra ./flybywire/fbw-a32nx/src/fonts/. ./build-a338x/src/fonts
cp -ra ./flybywire/fbw-a32nx/src/localization/. ./build-a338x/src/localization
cp -ra ./flybywire/fbw-a32nx/src/systems/. ./build-a338x/src/systems
cp -ra ./flybywire/fbw-a32nx/src/wasm/. ./build-a338x/src/wasm

cp -ra ./hdw-a339x/src/behavior/. ./build-a338x/src/behavior
cp -ra ./hdw-a339x/src/localization/. ./build-a338x/src/localization
mkdir -p ./build-a338x/src/model
cp -ra ./hdw-a339x/src/model/build.js ./build-a338x/src/model/build.js
cp -ra ./hdw-a339x/src/systems/. ./build-a338x/src/systems
cp -ra ./hdw-a339x/src/wasm/. ./build-a338x/src/wasm

cp -ra ./hdw-a338x/.env ./build-a338x/.env
cp -ra ./hdw-a338x/mach.config.js ./build-a338x/mach.config.js

cp -ra ./hdw-a338x/src/behavior/. ./build-a338x/src/behavior
cp -ra ./hdw-a338x/src/localization/. ./build-a338x/src/localization
cp -ra ./hdw-a338x/src/model/. ./build-a338x/src/model
cp -ra ./hdw-a338x/src/systems/. ./build-a338x/src/systems
cp -ra ./hdw-a338x/src/wasm/. ./build-a338x/src/wasm

FBW_HTML_UI=./flybywire/fbw-a32nx/src/base/flybywire-aircraft-a320-neo/html_ui
A339X_BASE=./hdw-a339x/src/base/headwindsim-aircraft-a330-900
A339X_LARGE_FILES=./large-files/hdw-a339x/src/base/headwindsim-aircraft-a330-900
OUT=./build-a338x/out/headwindsim-aircraft-a330-800
OUT_LOCK_HIGHLIGHT=./build-a338x/out/headwindsim-aircraft-a330-800-lock-highlight

mkdir -p $OUT/html_ui/{CSS,Fonts,Images,JS}
mkdir -p $OUT/html_ui/Pages/VCockpit/Instruments/Airliners
mkdir -p $OUT/html_ui/Pages/VLivery/Liveries/{Printer,Registration}

cp -ra $FBW_HTML_UI/CSS/. $OUT/html_ui/CSS/A338X
cp -ra $FBW_HTML_UI/Fonts/fbw-a32nx/. $OUT/html_ui/Fonts/A338X
cp -ra $FBW_HTML_UI/Images/fbw-a32nx/. $OUT/html_ui/Images/A338X
cp -ra $FBW_HTML_UI/JS/fbw-a32nx/. $OUT/html_ui/JS/A338X
cp -ra $FBW_HTML_UI/Pages/VCockpit/Instruments/Airliners/FlyByWire_A320_Neo/. $OUT/html_ui/Pages/VCockpit/Instruments/Airliners/Headwind_A338X
cp -ra $FBW_HTML_UI/Pages/VLivery/Liveries/A32NX_Registration/. $OUT/html_ui/Pages/VLivery/Liveries/Registration/A338X
cp -ra $FBW_HTML_UI/Pages/VLivery/Liveries/A32NX_Printer/. $OUT/html_ui/Pages/VLivery/Liveries/Printer/A338X

# copy base of A339X and the submodule large-files to out
# The simulator merges the files of all packages, so a folder named after the A339X gets its own name here: "A339X:A338X"
set +x
FOLDERS=(
  "ContentInfo/headwind-a330neo:ContentInfo/headwind-a330-800"
  "ModelBehaviorDefs/A339X:ModelBehaviorDefs/A338X"
  "SimObjects/Airplanes/Headwind_A330neo:SimObjects/Airplanes/Headwind_A330_800"
  "SimObjects/Airplanes/_Headwind_A330neo-LIVERY:SimObjects/Airplanes/_Headwind_A330_800-LIVERY"
  "config/a339x/a330-941:config/a338x/a330-841"
  "effects:effects"
  "html_ui/CSS/A339X:html_ui/CSS/A338X"
  "html_ui/Images/A339X:html_ui/Images/A338X"
  "html_ui/JS/A339X:html_ui/JS/A338X"
  "html_ui/Pages/A339X_Utils:html_ui/Pages/A338X_Utils"
  "html_ui/Pages/VCockpit/Instruments/A339X:html_ui/Pages/VCockpit/Instruments/A338X"
  "html_ui/Pages/VCockpit/Instruments/Airliners/Headwind_A339X:html_ui/Pages/VCockpit/Instruments/Airliners/Headwind_A338X"
  "html_ui/Pages/VLivery/Liveries/Printer/A339X:html_ui/Pages/VLivery/Liveries/Printer/A338X"
  "html_ui/Pages/VLivery/Liveries/Registration/A339X:html_ui/Pages/VLivery/Liveries/Registration/A338X"
)
known=(-name .editorconfig)
for folder in "${FOLDERS[@]}"; do
  from="${folder%%:*}"
  to="${folder##*:}"
  known+=(-o -path "./${from}/*")
  for base in "$A339X_BASE" "$A339X_LARGE_FILES"; do
    if [ -d "${base}/${from}" ]; then
      echo "copy ${base}/${from} to ${to}"
      mkdir -p "${OUT}/${to}"
      cp -ra "${base}/${from}/." "${OUT}/${to}"
    fi
  done
done

# stop if the A339X has files in a new folder, which would be missing in the A338X
for base in "$A339X_BASE" "$A339X_LARGE_FILES"; do
  missing=$(cd "$base" && find . -type f -not \( "${known[@]}" \))
  if [ -n "$missing" ]; then
    echo "Add the folder of these files from ${base} to FOLDERS in scripts/copy_a338x.sh:"
    echo "$missing"
    exit 1
  fi
done
set -x

mkdir -p $OUT_LOCK_HIGHLIGHT/ModelBehaviorDefs
cp -ra ./hdw-a339x/src/base/headwindsim-aircraft-a330-900-lock-highlight/ModelBehaviorDefs/A339X/. $OUT_LOCK_HIGHLIGHT/ModelBehaviorDefs/A338X

# the A338X has its own model files with other names
rm -f $OUT/SimObjects/Airplanes/Headwind_A330_800/model/A330_NEO*.xml

# copy base of A338X to out
cp -ra ./hdw-a338x/src/base/headwindsim-aircraft-a330-800/. $OUT

chmod +x ./build-a338x/src/wasm/fbw_a330/build.sh
