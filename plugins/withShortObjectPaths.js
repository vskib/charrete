/**
 * Windows limits paths to 260 characters, which the native build of some libraries exceeds.
 * This makes CMake replace long object-file folders with a short hash.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const SHORT_PATHS = `
android {
    defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=240"
            }
        }
    }
}
`;

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('CMAKE_OBJECT_PATH_MAX')) mod.modResults.contents += SHORT_PATHS;
    return mod;
  });
