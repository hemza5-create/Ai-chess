import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const iosRootDir = path.join(rootDir, 'ios', 'App');
const iosAppDir = path.join(iosRootDir, 'App');
const infoPlistPath = path.join(iosAppDir, 'Info.plist');
const pbxprojPath = path.join(iosRootDir, 'App.xcodeproj', 'project.pbxproj');
const entitlementsPath = path.join(iosAppDir, 'App.entitlements');
const exportOptionsPath = path.join(iosRootDir, 'ExportOptions.plist');

if (!fs.existsSync(infoPlistPath)) {
  console.warn('[configure-ios] ios/App/App/Info.plist not found (run `npx cap add ios` first), skipping.');
  process.exit(0);
}

const capacitorConfigPath = path.join(rootDir, 'capacitor.config.json');
let capacitorConfig = {};
if (fs.existsSync(capacitorConfigPath)) {
  try {
    capacitorConfig = JSON.parse(fs.readFileSync(capacitorConfigPath, 'utf8'));
  } catch (err) {
    console.warn('[configure-ios] Could not parse capacitor.config.json:', err.message);
  }
}

const configuredBundleId =
  typeof capacitorConfig.appId === 'string' && capacitorConfig.appId.trim()
    ? capacitorConfig.appId.trim()
    : 'com.hemza.aichess';
const configuredAppName =
  typeof capacitorConfig.appName === 'string' && capacitorConfig.appName.trim()
    ? capacitorConfig.appName.trim()
    : 'AI Chess';

const pkgPath = path.join(rootDir, 'package.json');
let marketingVersion = '1.1.0';
let buildNumber = '10100';
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const rawVer = typeof pkg.version === 'string' ? pkg.version.trim() : '';
    const m = /^(\d+)\.(\d+)\.(\d+)/.exec(rawVer);
    if (m) {
      marketingVersion = `${m[1]}.${m[2]}.${m[3]}`;
      buildNumber = String(Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]));
    }
  } catch {
    // keep defaults
  }
}

const firebaseConfigPath = path.join(rootDir, 'firebase-applet-config.json');
let firebaseProjectId = 'sage-catbird-jg33w';
let firebaseAuthDomain = `${firebaseProjectId}.firebaseapp.com`;
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const fbCfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
    if (typeof fbCfg.projectId === 'string' && fbCfg.projectId.trim()) {
      firebaseProjectId = fbCfg.projectId.trim();
    }
    if (typeof fbCfg.authDomain === 'string' && fbCfg.authDomain.trim()) {
      firebaseAuthDomain = fbCfg.authDomain.trim();
    }
  } catch {
    // keep defaults
  }
}

const xmlEscape = (val) =>
  String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const upsertPlistEntry = (plist, key, valueXml) => {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingRegex = new RegExp(
    `\\s*<key>${escapedKey}<\\/key>\\s*(?:<string>[\\s\\S]*?<\\/string>|<dict>[\\s\\S]*?<\\/dict>|<array>[\\s\\S]*?<\\/array>|<true\\s*\\/>|<false\\s*\\/>|<integer>[^<]*<\\/integer>)`,
    'm'
  );
  const replacement = `\n\t<key>${key}</key>\n\t${valueXml}`;
  if (existingRegex.test(plist)) {
    return plist.replace(existingRegex, replacement);
  }
  return plist.replace(/<\/dict>\s*<\/plist>/, `${replacement}\n</dict>\n</plist>`);
};

// 1. Harden Info.plist for App Store Connect, Ad-Hoc & Enterprise Signing + ATS + Privacy Descriptions
let infoPlist = fs.readFileSync(infoPlistPath, 'utf8');
infoPlist = upsertPlistEntry(infoPlist, 'CFBundleDisplayName', `<string>${xmlEscape(configuredAppName)}</string>`);
infoPlist = upsertPlistEntry(infoPlist, 'CFBundleShortVersionString', `<string>$(MARKETING_VERSION)</string>`);
infoPlist = upsertPlistEntry(infoPlist, 'CFBundleVersion', `<string>$(CURRENT_PROJECT_VERSION)</string>`);
infoPlist = upsertPlistEntry(infoPlist, 'ITSAppUsesNonExemptEncryption', '<false/>');
infoPlist = upsertPlistEntry(
  infoPlist,
  'NSAppTransportSecurity',
  `<dict>
		<key>NSAllowsArbitraryLoads</key>
		<false/>
		<key>NSAllowsArbitraryLoadsInWebContent</key>
		<false/>
	</dict>`
);
infoPlist = upsertPlistEntry(
  infoPlist,
  'NSMicrophoneUsageDescription',
  '<string>Used for optional chess voice commentary interaction.</string>'
);
infoPlist = upsertPlistEntry(
  infoPlist,
  'NSSpeechRecognitionUsageDescription',
  '<string>Used for optional voice chess coach commands.</string>'
);
infoPlist = upsertPlistEntry(
  infoPlist,
  'CFBundleURLTypes',
  `<array>
		<dict>
			<key>CFBundleTypeRole</key>
			<string>Editor</string>
			<key>CFBundleURLName</key>
			<string>${xmlEscape(configuredBundleId)}</string>
			<key>CFBundleURLSchemes</key>
			<array>
				<string>${xmlEscape(configuredBundleId)}</string>
			</array>
		</dict>
	</array>`
);
infoPlist = upsertPlistEntry(
  infoPlist,
  'LSApplicationQueriesSchemes',
  `<array>
		<string>https</string>
		<string>googleauth</string>
	</array>`
);
fs.writeFileSync(infoPlistPath, infoPlist, 'utf8');
console.log('[configure-ios] Hardened ios/App/App/Info.plist (ATS strict TLS, privacy keys, encryption flag, deep-link URL scheme)');

// 2. Write App.entitlements for Universal Links & Keychain Sharing
const associatedDomains = new Set([
  `applinks:${firebaseAuthDomain}`,
  `applinks:${firebaseProjectId}.web.app`,
]);
const extraAssociated = (process.env.IOS_ASSOCIATED_DOMAIN || '').trim();
if (extraAssociated) {
  associatedDomains.add(`applinks:${extraAssociated.replace(/^applinks:/i, '').replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`);
}

const entitlementsXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.developer.associated-domains</key>
	<array>
${Array.from(associatedDomains)
  .map((d) => `\t\t<string>${xmlEscape(d)}</string>`)
  .join('\n')}
	</array>
	<key>keychain-access-groups</key>
	<array>
		<string>$(AppIdentifierPrefix)${xmlEscape(configuredBundleId)}</string>
	</array>
</dict>
</plist>
`;
fs.writeFileSync(entitlementsPath, entitlementsXml, 'utf8');
console.log('[configure-ios] Updated ios/App/App/App.entitlements');

// 3. Sync GoogleService-Info.plist if present at root or via IOS_GOOGLE_SERVICE_INFO_B64 env
const targetGoogleServicePlist = path.join(iosAppDir, 'GoogleService-Info.plist');
const rootGoogleServicePlist = path.join(rootDir, 'GoogleService-Info.plist');
const envGoogleServiceB64 = (process.env.IOS_GOOGLE_SERVICE_INFO_B64 || '').trim();
if (envGoogleServiceB64) {
  try {
    const decoded = Buffer.from(envGoogleServiceB64, 'base64').toString('utf8');
    if (decoded.includes('<plist')) {
      fs.writeFileSync(targetGoogleServicePlist, decoded, 'utf8');
      console.log('[configure-ios] Wrote GoogleService-Info.plist from IOS_GOOGLE_SERVICE_INFO_B64');
    }
  } catch (err) {
    console.warn('[configure-ios] Failed decoding IOS_GOOGLE_SERVICE_INFO_B64:', err.message);
  }
} else if (fs.existsSync(rootGoogleServicePlist)) {
  fs.copyFileSync(rootGoogleServicePlist, targetGoogleServicePlist);
  console.log('[configure-ios] Copied root GoogleService-Info.plist into ios/App/App/');
}

// 4. Patch Xcode project.pbxproj signing & deployment compatibility settings
const developmentTeam = (process.env.IOS_DEVELOPMENT_TEAM || '').trim();
const provisioningSpecifier = (process.env.IOS_PROVISIONING_PROFILE_SPECIFIER || '').trim();
const explicitSignStyle = (process.env.IOS_CODE_SIGN_STYLE || '').trim();
const codeSignStyle =
  explicitSignStyle === 'Manual' || (provisioningSpecifier && explicitSignStyle !== 'Automatic')
    ? 'Manual'
    : 'Automatic';
const codeSignIdentity =
  (process.env.IOS_CODE_SIGN_IDENTITY || '').trim() ||
  (codeSignStyle === 'Manual' ? 'Apple Distribution' : 'Apple Development');
const exportMethod = (process.env.IOS_EXPORT_METHOD || 'app-store-connect').trim();

if (fs.existsSync(pbxprojPath)) {
  let pbx = fs.readFileSync(pbxprojPath, 'utf8');

  pbx = pbx
    .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = "${configuredBundleId}";`)
    .replace(/IPHONEOS_DEPLOYMENT_TARGET = [^;]+;/g, 'IPHONEOS_DEPLOYMENT_TARGET = 14.0;');

  const upsertBuildSetting = (src, key, formattedValue) => {
    const regex = new RegExp(`(\\b${key}\\s*=\\s*)[^;]+(;)`, 'g');
    if (regex.test(src)) {
      return src.replace(regex, `$1${formattedValue}$2`);
    }
    return src.replace(
      /(buildSettings\s*=\s*\{)/g,
      `$1\n\t\t\t\t${key} = ${formattedValue};`
    );
  };

  pbx = upsertBuildSetting(pbx, 'MARKETING_VERSION', `"${marketingVersion}"`);
  pbx = upsertBuildSetting(pbx, 'CURRENT_PROJECT_VERSION', `"${buildNumber}"`);
  pbx = upsertBuildSetting(pbx, 'CODE_SIGN_STYLE', codeSignStyle);
  pbx = upsertBuildSetting(pbx, 'CODE_SIGN_ENTITLEMENTS', '"App/App.entitlements"');

  if (developmentTeam) {
    pbx = upsertBuildSetting(pbx, 'DEVELOPMENT_TEAM', `"${developmentTeam}"`);
  }
  if (codeSignStyle === 'Manual') {
    pbx = upsertBuildSetting(pbx, 'CODE_SIGN_IDENTITY', `"${codeSignIdentity}"`);
    pbx = upsertBuildSetting(pbx, '"CODE_SIGN_IDENTITY[sdk=iphoneos*]"', `"${codeSignIdentity}"`);
    if (provisioningSpecifier) {
      pbx = upsertBuildSetting(pbx, 'PROVISIONING_PROFILE_SPECIFIER', `"${provisioningSpecifier}"`);
    }
  }

  fs.writeFileSync(pbxprojPath, pbx, 'utf8');
  console.log(
    `[configure-ios] Synced project.pbxproj (bundleId="${configuredBundleId}", version="${marketingVersion}" (${buildNumber}), signStyle=${codeSignStyle})`
  );
}

// 5. Write ExportOptions.plist for xcodebuild -exportArchive
const exportProfilesBlock =
  codeSignStyle === 'Manual' && provisioningSpecifier
    ? `\n\t<key>provisioningProfiles</key>\n\t<dict>\n\t\t<key>${xmlEscape(configuredBundleId)}</key>\n\t\t<string>${xmlEscape(provisioningSpecifier)}</string>\n\t</dict>`
    : '';
const exportTeamBlock = developmentTeam
  ? `\n\t<key>teamID</key>\n\t<string>${xmlEscape(developmentTeam)}</string>`
  : '';

const exportOptionsPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>${xmlEscape(exportMethod)}</string>
	<key>signingStyle</key>
	<string>${codeSignStyle === 'Manual' ? 'manual' : 'automatic'}</string>
	<key>compileBitcode</key>
	<false/>
	<key>stripSwiftSymbols</key>
	<true/>
	<key>uploadSymbols</key>
	<true/>${exportTeamBlock}${exportProfilesBlock}
</dict>
</plist>
`;
fs.writeFileSync(exportOptionsPath, exportOptionsPlist, 'utf8');
console.log(`[configure-ios] Generated ios/App/ExportOptions.plist (method=${exportMethod}, style=${codeSignStyle})`);
