# A338X - Airbus A330-800neo

The A338X is based on the A339X, in the same way as the A339X is based on the FlyByWire A32NX. This folder and
`hdw-a338x-common` only contain the files that are different. Everything else comes from `hdw-a339x`.

## How it is put together

`scripts/copy_a338x.sh` copies the sources on top of each other, `scripts/build.sh` calls it:

1. `build-common`: `flybywire/fbw-common`, `hdw-common`, `hdw-a339x-common`, `hdw-a338x-common`
2. `build-a338x/src`: `flybywire/fbw-a32nx/src`, `hdw-a339x/src`, `hdw-a338x/src`
3. `build-a338x/out`: the base package of the A339X, then the base package of this folder

The simulator merges the files of all installed packages. Folders with the name of the A339X in their path therefore get
the name of the A338X when they are copied, see `FOLDERS` in the script. Without this, one aircraft would overwrite the
other.

## Names

| A339X                                          | A338X                                          |
| ---------------------------------------------- | ---------------------------------------------- |
| `headwindsim-aircraft-a330-900`                | `headwindsim-aircraft-a330-800`                |
| `SimObjects/Airplanes/Headwind_A330neo`        | `SimObjects/Airplanes/Headwind_A330_800`       |
| `config/a339x/a330-941`                        | `config/a338x/a330-841`                        |
| `ModelBehaviorDefs/A339X`, `html_ui/.../A339X` | `ModelBehaviorDefs/A338X`, `html_ui/.../A338X` |
| `model/A330_NEO*`, `model/A330NEO_LOD*`        | `model/A338_NEO*`, `model/A338NEO_LOD*`        |

These keep the name of the A339X on purpose:

- Local variables and input events, for example `L:A339X_RUBBERDUCK`. Hardware profiles work with both aircraft.
- Source files, classes and WASM modules, for example `fadec_a339x` and `fadec-a339x.wasm`.
- The effects `effects/A339X_*.fx`. They are the same files in both packages. An effect that should look different in the
  A338X needs a new file name, which then has to be entered in its own `systems.cfg`.

## How to change something only for the A338X

Copy the file from `hdw-a339x/src` to the same place in `hdw-a338x/src`, with the folder names from the table above, and
change it there.

A file in this folder replaces the whole file of the A339X and no longer receives its changes. Most files here only differ
in a path. After changing one of them in the A339X, make the same change here. This shows all differences in the systems:

```sh
diff -r hdw-a339x/src/systems hdw-a338x/src/systems | grep -v "^Only in"
```

## Build

```sh
./scripts/dev-env/run.sh ./scripts/build.sh -r "a338x"
```

The package is `build-a338x/out/headwindsim-aircraft-a330-800`.

## Geometry

The fuselage is 10 frames shorter than the one of the A330-900. Seen from the wing, everything in front of it is 3.214 m
(10.544 ft) further aft, everything behind it is 2.143 m (7.030 ft) further forward. The cockpit model has the node
`A338_COCKPIT_OFFSET` for this.

Positions in `flight_model.cfg` are in feet from the datum, negative values are further aft. For a place on the real
aircraft, with `d` in metres behind the nose: `x = -22.2 - 23.19 * (d - 24.95) / 7.27`.

`hdw-a338x-common/.../EFB/Assets/SeatOutlineBg.tsx` is the drawing behind the seats in the flyPad. It is a full copy with
the shorter fuselage, the doors and the lavatories of the A330-800.

## Weights, limits and cabin

The values are those of the A330-841 WV820 with the cabin of OY-GKN: 42 + 263 = 305 seats. They come from the EASA data
sheet A.004, the Airbus document "A330 Aircraft Characteristics" and the published seat map. Most of them are in more than
one file, which must always agree:

| Value                                  | Files                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| Payload stations, seats and cargo      | `flight_model.cfg`, `cabin.json5`, `src/wasm/systems/a320_systems/src/payload/mod.rs`     |
| Empty weight and its center of gravity | `flight_model.cfg`, `airframe.json5`, `src/wasm/systems/a320_systems/src/airframe/mod.rs` |
| Maximum weights and CG limits          | `flight_model.cfg`, `airframe.json5`, `src/systems/shared/src/AirframeLimits.ts` (MCDU)   |

`AirframeLimits.ts` also has the empty weight, as the lowest zero fuel weight the MCDU accepts.

The positions of the fuel tanks are the same in both aircraft, except for the trim tank, which is further forward in the
shorter A338X. They are in two places:

- all tanks: `flight_model.cfg` of each aircraft
- trim tank: `TRIM_TANK_POSITION` in `airframe/mod.rs` of each aircraft, the other tanks:
  `hdw-a339x/src/wasm/systems/a320_systems/src/fuel/mod.rs`, which the A338X uses as well

They are not the real places of the tanks, because a tank in the simulator cannot move its center of gravity with the fuel
quantity. The positions are chosen so that the total fuel has its real center of gravity, within about 1 % MAC on average and
2 % MAC at most.

The automatic center of gravity control with the trim tank is in `hdw-a339x/src/systems/systems-host/systems/FuelTransfer`, and
both aircraft use the same target.

These values are estimates, because no public source has them:

- Empty weight 126 t. The weight of OY-GKN is not public, the Airbus reference value is 130.5 t.
- Center of gravity of the empty aircraft, 26.2 % like the A330-900
- Pitch inertia, scaled from the A330-900 with the length of the aircraft
- CG limits below 200 t, for landing and in flight, derived from the A330-900

## Still the same as the A339X

These parts need their own values before this is a real A330-800:

- `flight_model.cfg`: aerodynamic coefficients, area of the vertical stabilizer, roll and yaw inertia, contact points
- Speeds and performance tables
