import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const errors = [];
const warnings = [];
const passed = [];

const check = (cond, okMsg, errMsg, isWarn = false) => {
  if (cond) {
    passed.push(okMsg);
  } else if (isWarn) {
    warnings.push(errMsg);
  } else {
    errors.push(errMsg);
  }
};

// 1. Verify capacitor.config.json
const capPath = path.join(rootDir, 'capacitor.config.json');
if (fs.existsSync(capPath)) {
  try {
    const cap = JSON.parse(fs.readFileSync(capPath, 'utf8'));
    check(
      typeof cap.appId === 'string' && /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i.test(cap.appId),
      `Capacitor appId valid (${cap.appId})`,
      'capacitor.config.json has an invalid reverse-DNS appId'
    );
    check(
      cap.server?.androidScheme === 'https',
      'Capacitor Android scheme configured (https)',
      'capacitor.config.json missing server.androidScheme=https'
    );
    check(
      cap.android?.allowMixedContent === false,
      'Android mixed content disabled in capacitor.config.json',
      'capacitor.config.json should set android.allowMixedContent=false'
    );
  } catch (err) {
    errors.push(`Failed parsing capacitor.config.json: ${err.message}`);
  }
} else {
  errors.push('capacitor.config.json is missing');
}

// 2. Verify configure-android.mjs exists and enforces signing/TLS rules
const androidScript = path.join(rootDir, 'scripts', 'configure-android.mjs');
if (fs.existsSync(androidScript)) {
  const src = fs.readFileSync(androidScript, 'utf8');
  check(
    src.includes('signingConfigs') && src.includes('enableV2Signing') && src.includes('enableV3Signing'),
    'Android Gradle script configures v1-v4 APK/AAB digital signing',
    'scripts/configure-android.mjs is missing v1-v4 signingConfigs configuration'
  );
  check(
    src.includes('network_security_config') && src.includes('cleartextTrafficPermitted="false"'),
    'Android script enforces TLS via network_security_config.xml',
    'scripts/configure-android.mjs is missing network_security_config enforcement'
  );
  check(
    src.includes('com.google.gms:google-services') &&
      src.includes('com.google.gms.google-services') &&
      src.includes('com.google.firebase:firebase-bom'),
    'Android Gradle script configures Google Services plugin & Firebase BoM libraries',
    'scripts/configure-android.mjs is missing Google Services plugin or Firebase BoM setup'
  );
} else {
  errors.push('scripts/configure-android.mjs is missing');
}

// 3. Verify generated Android manifest when present
const androidManifest = path.join(rootDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(androidManifest)) {
  const xml = fs.readFileSync(androidManifest, 'utf8');
  check(
    xml.includes('android:networkSecurityConfig="@xml/network_security_config"') &&
      xml.includes('android:usesCleartextTraffic="false"'),
    'Generated AndroidManifest.xml enforces network_security_config & no cleartext',
    'Run `node scripts/configure-android.mjs` to update AndroidManifest.xml'
  );
} else {
  warnings.push('android/ directory not generated locally (will run during Capacitor CI build)');
}

for (const msg of passed) console.log(`PASS: ${msg}`);
for (const msg of warnings) console.warn(`WARN: ${msg}`);
for (const msg of errors) console.error(`FAIL: ${msg}`);

if (errors.length > 0) {
  process.exit(1);
}
