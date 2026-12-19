/** expo-camera has no option to leave out its Google Play document scanner, so set its build switch here. */
const { AndroidConfig, withGradleProperties } = require('expo/config-plugins');

module.exports = (config) =>
  withGradleProperties(config, (mod) => {
    mod.modResults = AndroidConfig.BuildProperties.updateAndroidBuildProperty(mod.modResults, 'expo.camera.document-scanner-enabled', 'false');
    return mod;
  });
