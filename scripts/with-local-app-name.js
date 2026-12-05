const fs = require('node:fs/promises');
const path = require('node:path');
const {
  AndroidConfig,
  IOSConfig,
  XML,
  withDangerousMod,
  withInfoPlist,
  withXcodeProject,
} = require('expo/config-plugins');

module.exports = function withLocalAppName(config) {
  const localName = `${config.name} (L)`;

  config = withInfoPlist(config, (config) => {
    config.modResults.CFBundleDisplayName = '$(STANCONNECT_DISPLAY_NAME)';
    return config;
  });

  config = withXcodeProject(config, (config) => {
    const project = config.modResults;
    const [, target] = IOSConfig.Target.findFirstNativeTarget(project);
    const configurations = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      target.buildConfigurationList,
    );

    for (const [, configuration] of configurations) {
      const name = configuration.name === 'Debug' ? localName : config.name;
      configuration.buildSettings.STANCONNECT_DISPLAY_NAME = JSON.stringify(name);
    }

    return config;
  });

  return withDangerousMod(config, ['android', async (config) => {
    const valuesDir = path.join(config.modRequest.platformProjectRoot, 'app/src/debug/res/values');
    await fs.mkdir(valuesDir, { recursive: true });
    await XML.writeXMLAsync({
      path: path.join(valuesDir, 'local_app_name.xml'),
      xml: {
        resources: {
          string: [AndroidConfig.Resources.buildResourceItem({ name: 'app_name', value: localName })],
        },
      },
    });
    return config;
  }]);
};
