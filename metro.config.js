const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);
// Expo discovers every .env* file in dev but strips private values only from its supported names.
config.resolver.blockList = [].concat(config.resolver.blockList ?? [],
  /(?:^|[/\\])\.env(?!(?:\.(?:local|(?:development|production)(?:\.local)?))?$)[^/\\]*$/);

module.exports = withUniwindConfig(config, {
  cssEntryFile: './src/native/global.css',
  dtsFile: './src/native/uniwind-types.d.ts',
});
