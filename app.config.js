module.exports = ({ config }) => {
  if (process.env.STANCONNECT_APP_VARIANT !== 'staging') {
    return config;
  }

  return {
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier: 'store.stan.staging',
    },
    plugins: [
      ...config.plugins,
      // Keep Metro launch links on the local development build.
      ['expo-dev-client', { addGeneratedScheme: false }],
    ],
  };
};
