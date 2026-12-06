const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = ({ config }) => {
  const staging = process.env.STANCONNECT_APP_VARIANT === 'staging';
  const enableRemoteNotifications = staging && process.env.STANCONNECT_IOS_APS_ENVIRONMENT === 'production';
  const appConfig = {
    ...config,
    plugins: [
      ...config.plugins,
      ['expo-notifications', { enableRemoteNotifications, mode: 'production' }],
    ],
  };

  if (staging) {
    appConfig.ios = { ...config.ios, bundleIdentifier: 'com.leonsilicon.stanconnect' };
    // Keep Metro launch links on the local development build.
    appConfig.plugins.push(['expo-dev-client', { addGeneratedScheme: false }]);
  }

  if (enableRemoteNotifications) return appConfig;

  // Incremental prebuild can retain APNs from a previous build.
  return withEntitlementsPlist(appConfig, (config) => {
    delete config.modResults['aps-environment'];
    return config;
  });
};
