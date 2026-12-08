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

const normalizeSha256 = (raw) => {
  if (typeof raw !== 'string') return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 64) return null;
  return hex.match(/.{2}/g)?.join(':') ?? null;
};

let capAppId = '';
let fbConfig = null;

// 1. Verify capacitor.config.json (App ID, HTTPS scheme, OAuth navigation allowlist)
const capPath = path.join(rootDir, 'capacitor.config.json');
if (fs.existsSync(capPath)) {
  try {
    const cap = JSON.parse(fs.readFileSync(capPath, 'utf8'));
    capAppId = typeof cap.appId === 'string' ? cap.appId.trim() : '';
    check(
      /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i.test(capAppId),
      `Capacitor appId valid (${capAppId})`,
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
    const allowNav = Array.isArray(cap.server?.allowNavigation) ? cap.server.allowNavigation : [];
    check(
      allowNav.includes('accounts.google.com') && allowNav.includes('*.googleapis.com'),
      'Capacitor server.allowNavigation permits Google OAuth endpoints',
      'capacitor.config.json server.allowNavigation should include accounts.google.com and *.googleapis.com'
    );
  } catch (err) {
    errors.push(`Failed parsing capacitor.config.json: ${err.message}`);
  }
} else {
  errors.push('capacitor.config.json is missing');
}

// 2. Verify firebase-applet-config.json (Project, AuthDomain, Database ID, OAuth Web Client ID)
const fbConfigPath = path.join(rootDir, 'firebase-applet-config.json');
if (fs.existsSync(fbConfigPath)) {
  try {
    fbConfig = JSON.parse(fs.readFileSync(fbConfigPath, 'utf8'));
    const validClientId =
      typeof fbConfig.oAuthClientId === 'string' &&
      /^\d+-[a-z0-9_.-]+\.apps\.googleusercontent\.com$/i.test(fbConfig.oAuthClientId.trim());
    check(
      Boolean(fbConfig.projectId && fbConfig.authDomain && fbConfig.appId),
      `Firebase web config valid (${fbConfig.projectId}, authDomain=${fbConfig.authDomain})`,
      'firebase-applet-config.json missing projectId, authDomain, or appId'
    );
    check(
      validClientId,
      `Firebase Web OAuth Client ID valid (${fbConfig.oAuthClientId})`,
      'firebase-applet-config.json oAuthClientId is missing or invalid'
    );
  } catch (err) {
    errors.push(`Failed parsing firebase-applet-config.json: ${err.message}`);
  }
} else {
  errors.push('firebase-applet-config.json is missing');
}

// 3. Verify google-services.json alignment with firebase-applet-config.json & capacitor.config.json
const gsPath = path.join(rootDir, 'google-services.json');
if (fs.existsSync(gsPath)) {
  try {
    const gs = JSON.parse(fs.readFileSync(gsPath, 'utf8'));
    const gsProjectId = gs?.project_info?.project_id || '';
    const gsNumber = String(gs?.project_info?.project_number || '');
    check(
      Boolean(fbConfig?.projectId && gsProjectId === fbConfig.projectId),
      `google-services.json project_id matches firebase-applet-config.json (${gsProjectId})`,
      `google-services.json project_id (${gsProjectId}) mismatches firebase-applet-config.json (${fbConfig?.projectId})`
    );
    check(
      Boolean(fbConfig?.messagingSenderId && gsNumber === String(fbConfig.messagingSenderId)),
      `google-services.json project_number matches messagingSenderId (${gsNumber})`,
      'google-services.json project_number mismatches messagingSenderId'
    );

    const clients = Array.isArray(gs?.client) ? gs.client : [];
    const matchedClient = clients.find(
      (c) => c?.client_info?.android_client_info?.package_name === capAppId
    );
    check(
      Boolean(matchedClient),
      `google-services.json Android package matches Capacitor appId (${capAppId})`,
      `google-services.json missing Android client for package "${capAppId}"`
    );

    const oauthClients = Array.isArray(matchedClient?.oauth_client) ? matchedClient.oauth_client : [];
    const webClient = oauthClients.find((o) => o?.client_type === 3);
    const androidClients = oauthClients.filter((o) => o?.client_type === 1);
    check(
      Boolean(
        webClient?.client_id &&
          fbConfig?.oAuthClientId &&
          webClient.client_id.trim() === fbConfig.oAuthClientId.trim()
      ),
      'google-services.json Web OAuth Client (type 3) matches firebase-applet-config.json oAuthClientId',
      'google-services.json Web OAuth Client (type 3) mismatches firebase-applet-config.json oAuthClientId'
    );

    const validSha1Clients = androidClients.filter(
      (o) =>
        typeof o?.android_info?.certificate_hash === 'string' &&
        /^[0-9a-fA-F]{40}$/.test(o.android_info.certificate_hash.trim())
    );
    check(
      androidClients.length === validSha1Clients.length,
      validSha1Clients.length > 0
        ? `google-services.json contains ${validSha1Clients.length} valid Android SHA-1 OAuth certificate(s)`
        : 'google-services.json SHA-1 entries structurally valid',
      'google-services.json contains an invalid Android client_type=1 SHA-1 certificate_hash'
    );
    check(
      validSha1Clients.length > 0,
      'Native Android SHA-1 OAuth client (client_type=1) present in google-services.json',
      'google-services.json has Web OAuth client (type 3) synced; add APK SHA-1 in Firebase Console only if using native Credential Manager without Web OAuth redirect',
      true
    );
  } catch (err) {
    errors.push(`Failed parsing google-services.json: ${err.message}`);
  }
} else {
  warnings.push('google-services.json not found in project root');
}

// 4. Verify configure-android.mjs enforces v1-v4 signing, TLS, Firebase BoM, and OAuth deep links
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
  check(
    src.includes('auth-complete') && src.includes('__/auth/'),
    'Android script configures Firebase OAuth browser routing & deep-link callback',
    'scripts/configure-android.mjs is missing OAuth auth-complete deep link configuration'
  );
} else {
  errors.push('scripts/configure-android.mjs is missing');
}

// 5. Verify server.ts & vite.config.ts OAuth CSP/COOP & Asset Links configuration
const serverPath = path.join(rootDir, 'server.ts');
if (fs.existsSync(serverPath)) {
  const serverSrc = fs.readFileSync(serverPath, 'utf8');
  check(
    serverSrc.includes("policy: 'same-origin-allow-popups'") &&
      serverSrc.includes("'https://accounts.google.com'"),
    'Server Helmet enforces OAuth-compatible COOP (same-origin-allow-popups) & Google OAuth CSP directives',
    'server.ts missing OAuth-compatible COOP or accounts.google.com CSP allowlist'
  );
  check(
    serverSrc.includes('/.well-known/assetlinks.json') &&
      serverSrc.includes('collectConfiguredAndroidSha256Fingerprints'),
    'Server /.well-known/assetlinks.json normalizes and serves Android SHA-256 fingerprints',
    'server.ts missing /.well-known/assetlinks.json SHA-256 handler'
  );
}

const vitePath = path.join(rootDir, 'vite.config.ts');
if (fs.existsSync(vitePath)) {
  const viteSrc = fs.readFileSync(vitePath, 'utf8');
  check(
    viteSrc.includes('well-known'),
    'PWA Workbox excludes /.well-known/* from SPA fallback for Android Asset Links',
    'vite.config.ts should exclude /.well-known/ in Workbox navigateFallbackDenylist'
  );
}

// 6. Validate configured ANDROID_SHA256_CERT_FINGERPRINTS format when provided
const envSha256Raw = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS || '').trim();
if (envSha256Raw) {
  const tokens = envSha256Raw.split(/[\s,;]+/).filter(Boolean);
  const normalized = tokens.map(normalizeSha256);
  check(
    tokens.length > 0 && normalized.every(Boolean),
    `ANDROID_SHA256_CERT_FINGERPRINTS valid (${normalized.length} SHA-256 fingerprint(s))`,
    'ANDROID_SHA256_CERT_FINGERPRINTS contains an invalid SHA-256 fingerprint (must be 64 hex chars / 32 colon-hex bytes)'
  );
}

// 7. Verify generated Android manifest & synced google-services.json when present
const androidManifest = path.join(rootDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(androidManifest)) {
  const xml = fs.readFileSync(androidManifest, 'utf8');
  check(
    xml.includes('android:networkSecurityConfig="@xml/network_security_config"') &&
      xml.includes('android:usesCleartextTraffic="false"'),
    'Generated AndroidManifest.xml enforces network_security_config & no cleartext',
    'Run `node scripts/configure-android.mjs` to update AndroidManifest.xml'
  );
  const androidGs = path.join(rootDir, 'android', 'app', 'google-services.json');
  check(
    fs.existsSync(androidGs),
    'android/app/google-services.json synced into Android project',
    'android/app/google-services.json missing; run `node scripts/configure-android.mjs`'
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
