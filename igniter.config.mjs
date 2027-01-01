import fs from 'fs';
import { ExecTask, TaskOfTasks } from '@flybywiresim/igniter';

// Everything that differs between the aircraft. The tasks below are the same for all of them.
const AIRCRAFT = [
  {
    name: 'a339x',
    variant: 'A330-941',
    packageName: 'headwindsim-aircraft-a330-900',
    simObject: 'Headwind_A330neo',
    fbwFolder: 'fbw_a330',
    // Suffix of the extra-backend and FADEC WASM modules
    wasmSuffix: 'a339x',
    sharedTextures: true,
    liveryPackage: true,
  },
  {
    // Based on the A339X, see hdw-a338x/README.md
    name: 'a338x',
    variant: 'A330-841',
    packageName: 'headwindsim-aircraft-a330-800',
    simObject: 'Headwind_A330_800',
    fbwFolder: 'fbw_a330',
    // The WASM modules of the A339X are used, so they keep its name
    wasmSuffix: 'a339x',
    fadecFolder: 'fadec_a339x',
    sharedTextures: true,
    liveryPackage: false,
  },
  {
    name: 'a333x',
    variant: 'A330-300',
    packageName: 'headwindsim-aircraft-a330-300',
    simObject: 'Headwind_A330_300',
    fbwFolder: 'fbw_a330',
    wasmSuffix: 'a333x',
    sharedTextures: true,
    liveryPackage: false,
  },
  {
    name: 'su95x',
    variant: 'SSJ100-95B',
    packageName: 'headwindsim-aircraft-su100-95',
    simObject: 'Headwind_SU95',
    fbwFolder: 'fbw_su95x',
    wasmSuffix: 'a32nx',
    sharedTextures: false,
    liveryPackage: true,
  },
];

async function getAircraftTasks({
  name,
  variant,
  packageName,
  simObject,
  fbwFolder,
  wasmSuffix,
  fadecFolder = `fadec_${name}`,
  sharedTextures,
  liveryPackage,
}) {
  const instrumentTasks = `./build-${name}/src/systems/instruments/buildSrc/igniter/tasks.mjs`;

  // The build folder only exists after scripts/copy_<name>.sh, which scripts/build.sh runs for the selected aircraft.
  if (!fs.existsSync(new URL(instrumentTasks, import.meta.url))) {
    return [];
  }

  const { getInstrumentsIgniterTasks } = await import(instrumentTasks);

  const id = name.toUpperCase();
  const npmRun = `npm run build-${name}`;
  const src = `build-${name}/src`;
  const out = `build-${name}/out/${packageName}`;
  const instruments = `${out}/html_ui/Pages/VCockpit/Instruments/${id}`;
  const panel = `${out}/SimObjects/Airplanes/${simObject}/panel`;

  const tasks = [
    new TaskOfTasks(name, [
      // Prepare the out folder and any other pre tasks.
      // Currently, these can be run in parallel but in the future, we may need to run them in sequence if there are any dependencies.
      new TaskOfTasks(
        'preparation',
        [
          new TaskOfTasks(
            'copy',
            [
              ...(sharedTextures
                ? [
                    new ExecTask('textures-cockpit', `${npmRun}:copy-textures-cockpit`),
                    new ExecTask('textures-fuselage', `${npmRun}:copy-textures-fuselage`),
                  ]
                : []),
              new ExecTask('cargo-config', `${npmRun}:copy-cargo-config`),
              new ExecTask('cmake-config', `${npmRun}:copy-cmake-config`),
            ],
            true,
          ),
          new TaskOfTasks(
            'localization',
            [
              new ExecTask('efb-translation', `${npmRun}:efb-translation`),
              new ExecTask('locPak-translation', `${npmRun}:locPak-translation`),
            ],
            true,
          ),
        ],
        false,
      ),

      new TaskOfTasks(variant, [
        // Group all typescript and react build tasks together.
        new TaskOfTasks(
          'build',
          [
            new ExecTask('model', `${npmRun}:model`, [
              `${src}/model`,
              `${out}/SimObjects/Airplanes/${simObject}/model`,
            ]),
            new ExecTask('behavior', `${npmRun}:behavior`, [
              `${src}/behavior`,
              `${out}/ModelBehaviorDefs/${id}/generated`,
            ]),
            // Both bundles contain code from many shared folders, so they are rebuilt after any change in the sources (see scripts/build.sh).
            new ExecTask('extras-host', `${npmRun}:extras-host`, [`${src}/systems.sha1`, `${instruments}/ExtrasHost`]),
            new ExecTask('systems-host', `${npmRun}:systems-host`, [
              `${src}/systems.sha1`,
              `${instruments}/SystemsHost`,
            ]),
            new TaskOfTasks('instruments', getInstrumentsIgniterTasks(), true),
          ],
          true,
        ),

        // Group all WASM build tasks together but separate from the rest of the tasks as build run more stable like this.
        new TaskOfTasks(
          'wasm',
          [
            new ExecTask('systems', `${npmRun}:systems`, [
              `${src}/wasm/systems`,
              'build-common/src/wasm/systems',
              'Cargo.lock',
              'Cargo.toml',
              `${panel}/systems.wasm`,
            ]),
            new ExecTask('systems-fbw', `${npmRun}:fbw`, [
              `${src}/wasm/${fbwFolder}`,
              'build-common/src/wasm/fbw_common',
              `${panel}/fbw.wasm`,
            ]),
            new ExecTask('systems-terronnd', `${npmRun}:terronnd`, [
              'build-common/src/wasm/terronnd',
              `${panel}/terronnd.wasm`,
              `build-common/src/wasm/terronnd/out/terronnd_${id}.wasm`,
            ]),
            new ExecTask('cpp-wasm-cmake', 'npm run build:cpp-wasm-cmake', [
              'build-common/src/wasm/cpp-msfs-framework',
              'build-common/src/wasm/extra-backend',
              'build-common/src/wasm/fadec_common',
              `${src}/wasm/extra-backend-${wasmSuffix}`,
              `${src}/wasm/${fadecFolder}`,
              `${panel}/extra-backend-${wasmSuffix}.wasm`,
              `${panel}/fadec-${wasmSuffix}.wasm`,
            ]),
          ],
          true,
        ),
      ]),

      /*
      A339X only:
      new TaskOfTasks('ACJ330neo', [
        // Group all WASM build tasks together but separate from the rest of the tasks as build run more stable like this.
        new TaskOfTasks(
          'wasm',
          [
            new ExecTask('copy-wasm', 'npm run build-a339x-acj:copy-wasm'),
            new ExecTask('systems', 'npm run build-a339x-acj:systems', [
              'build-a339x-acj/src/wasm/systems',
              'build-common/src/wasm/systems',
              'Cargo.lock',
              'Cargo.toml',
              'build-a339x/out/headwindsim-aircraft-a330-900/SimObjects/Airplanes/Headwind_ACJ330_900/panel/systems.wasm',
            ]),
          ],
          true,
        ),
      ]),
      */

      // Create final package meta files.
      new TaskOfTasks('dist', [
        new ExecTask('metadata', `${npmRun}:metadata`),
        new ExecTask('manifests', `${npmRun}:manifest`),
      ]),
    ]),
  ];

  // Livery Package Task
  if (liveryPackage) {
    tasks.push(
      new TaskOfTasks(`${name}-livery-package`, [
        new TaskOfTasks(
          'preparation',
          [new ExecTask('copy-base-files', `${npmRun}-livery-package:copy-base-files`)],
          true,
        ),
        new TaskOfTasks('dist', [new ExecTask('manifests', `${npmRun}-livery-package:manifest`)]),
      ]),
    );
  }

  return tasks;
}

export default new TaskOfTasks('all', (await Promise.all(AIRCRAFT.map(getAircraftTasks))).flat());
