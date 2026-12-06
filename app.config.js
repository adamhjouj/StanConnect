const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = ({ config }) => {
  const staging = process.env.STANCONNECT_APP_VARIANT === 'staging';
  // A signed build can only carry the APNs environment its provisioning profile grants. vpx _ios signs the development
  // build with Xcode's development profile, which uses the APNs sandbox. TestFlight needs an App Store profile with
  // push, which the archive script detects. Expo's push service picks the matching APNs environment for each token.
  const apsEnvironment = staging
    ? process.env.STANCONNECT_IOS_APS_ENVIRONMENT === 'production' ? 'production' : null
    : 'development';
  const appConfig = {
    ...config,
    plugins: [
      ...config.plugins,
      ['expo-notifications', { enableRemoteNotifications: apsEnvironment !== null, mode: apsEnvironment ?? 'production' }],
    ],
  };

  if (staging) {
    appConfig.ios = { ...config.ios, bundleIdentifier: 'com.leonsilicon.stanconnect' };
    // Keep Metro launch links on the local development build.
    appConfig.plugins.push(['expo-dev-client', { addGeneratedScheme: false }]);
  }

  // Incremental prebuild keeps entitlements from the previous build, so set or clear APNs every time.
  return withEntitlementsPlist(appConfig, (config) => {
    if (apsEnvironment) config.modResults['aps-environment'] = apsEnvironment;
    else delete config.modResults['aps-environment'];
    return config;
  });
};
