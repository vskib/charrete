/**
 * Signs release builds with a key kept outside the repository (~/.charrette/keystore.properties).
 * Every build given to testers must use the same key, or an update forces an uninstall (data loss).
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING = `
def charretteKeys = new Properties()
def charretteKeyFile = new File(System.getProperty('user.home'), '.charrette/keystore.properties')
if (charretteKeyFile.exists()) charretteKeyFile.withInputStream { charretteKeys.load(it) }
android {
    signingConfigs {
        if (charretteKeyFile.exists()) {
            charrette {
                storeFile new File(charretteKeyFile.parentFile, charretteKeys['storeFile'])
                storePassword charretteKeys['password']
                keyAlias charretteKeys['alias']
                keyPassword charretteKeys['password']
            }
        }
    }
    buildTypes {
        release {
            if (charretteKeyFile.exists()) signingConfig signingConfigs.charrette
        }
    }
}
`;

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('charretteKeys')) mod.modResults.contents += SIGNING;
    return mod;
  });
