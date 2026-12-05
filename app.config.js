const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = ({ config }) => {
  const staging = process.env.STANCONNECT_APP_VARIANT === 'staging';
  const plugins = [
    ...config.plugins,
    ['expo-notifications', { enableRemoteNotifications: staging }],
  ];

  if (!staging) {
    // Incremental prebuild can retain APNs from a previous build, which wildcard profiles cannot sign.
    return withEntitlementsPlist({ ...config, plugins }, (config) => {
      delete config.modResults['aps-environment'];
      return config;
    });
  }

  return {
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier: 'store.stan.staging',
    },
    plugins: [
      ...plugins,
      // Keep Metro launch links on the local development build.
      ['expo-dev-client', { addGeneratedScheme: false }],
    ],
  };
};
