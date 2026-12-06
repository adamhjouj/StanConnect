#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || ! "$2" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]]; then
  echo "Usage: $0 PROFILE.mobileprovision BUILD_NUMBER OUTPUT_DIRECTORY" >&2
  exit 2
fi

profile="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
build_number="$2"
mkdir -p "$3"
output="$(cd "$3" && pwd)"
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

export EXPO_NO_DOTENV=1
export STANCONNECT_APP_VARIANT=staging
bundle_id="$(node -p 'require("expo/config").getConfig(process.cwd()).exp.ios.bundleIdentifier')"
profile_plist="$output/profile.plist"
security cms -D -i "$profile" -o "$profile_plist"
plist=/usr/libexec/PlistBuddy
team_id="$("$plist" -c 'Print TeamIdentifier:0' "$profile_plist")"
profile_uuid="$("$plist" -c 'Print UUID' "$profile_plist")"
application_id="$("$plist" -c 'Print Entitlements:application-identifier' "$profile_plist")"
if [[ "$application_id" != "$team_id.$bundle_id" ||
      "$("$plist" -c 'Print Entitlements:beta-reports-active' "$profile_plist" 2>/dev/null)" != true ]]; then
  echo "Use an App Store Connect provisioning profile for $bundle_id." >&2
  exit 1
fi
STANCONNECT_IOS_APS_ENVIRONMENT="$("$plist" -c 'Print Entitlements:aps-environment' "$profile_plist" 2>/dev/null || true)"
export STANCONNECT_IOS_APS_ENVIRONMENT

node <<'NODE'
const keys = ['EXPO_PUBLIC_STANCONNECT_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
const [api, supabase, publishableKey] = keys.map(key => process.env[key]?.trim());
if (api || supabase || publishableKey) {
  const isHttps = value => URL.canParse(value) && new URL(value).protocol === 'https:';
  if (!isHttps(api) || !isHttps(supabase) || !publishableKey) {
    throw new Error(`Configure all of ${keys.join(', ')} with HTTPS service URLs.`);
  }
} else {
  console.log('Building the welcome screen preview without a hosted API.');
}
NODE

profile_dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profile_dir"
installed_profile="$profile_dir/$profile_uuid.mobileprovision"
if [[ ! "$profile" -ef "$installed_profile" ]]; then
  cp "$profile" "$installed_profile"
fi

./node_modules/.bin/expo prebuild --platform ios --clean --no-install
pod install --project-directory=ios

node - "$bundle_id" "$team_id" "$profile_uuid" "$build_number" <<'NODE'
const fs = require('node:fs');
const xcode = require('xcode');
const [bundleId, teamId, profileUuid, buildNumber] = process.argv.slice(2);
const projectPath = 'ios/StanConnect.xcodeproj/project.pbxproj';
const project = xcode.project(projectPath).parseSync();
const bundleIdValues = [bundleId, JSON.stringify(bundleId)];
const target = Object.values(project.pbxXCBuildConfigurationSection()).find(config =>
  config.name === 'Release' && bundleIdValues.includes(config.buildSettings?.PRODUCT_BUNDLE_IDENTIFIER));
if (!target) throw new Error(`Cannot find the Release configuration for ${bundleId}`);
Object.assign(target.buildSettings, {
  CODE_SIGN_STYLE: 'Manual',
  CODE_SIGN_IDENTITY: '"Apple Distribution"',
  DEVELOPMENT_TEAM: teamId,
  PROVISIONING_PROFILE_SPECIFIER: profileUuid,
  CURRENT_PROJECT_VERSION: buildNumber,
});
fs.writeFileSync(projectPath, project.writeSync());
NODE
"$plist" -c "Set CFBundleVersion $build_number" ios/StanConnect/Info.plist

export_options="$output/ExportOptions.plist"
python3 - "$export_options" "$bundle_id" "$team_id" "$profile_uuid" <<'PY'
import plistlib
import sys

path, bundle_id, team_id, profile_uuid = sys.argv[1:]
with open(path, 'wb') as output:
    plistlib.dump({
        'method': 'app-store-connect',
        'teamID': team_id,
        'signingStyle': 'manual',
        'signingCertificate': 'Apple Distribution',
        'provisioningProfiles': {bundle_id: profile_uuid},
        'testFlightInternalTestingOnly': True,
        'manageAppVersionAndBuildNumber': False,
    }, output)
PY

xcodebuild -quiet archive \
  -workspace ios/StanConnect.xcworkspace -scheme StanConnect \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$output/StanConnect.xcarchive"
xcodebuild -exportArchive -archivePath "$output/StanConnect.xcarchive" \
  -exportOptionsPlist "$export_options" -exportPath "$output/ipa"
