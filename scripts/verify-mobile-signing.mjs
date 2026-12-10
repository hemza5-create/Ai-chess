import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const errors = [];
const warnings = [];
const infos = [];
const passed = [];

const check = (cond, okMsg, errMsg, severity = 'error') => {
  if (cond) {
    passed.push(okMsg);
  } else if (severity === 'info') {
    infos.push(errMsg);
  } else if (severity === 'warn' || severity === true) {
    warnings.push(errMsg);
  } else {
    errors.push(errMsg);
  }
};

const normalizeHexColon = (raw, expectedBytes) => {
  if (typeof raw !== 'string') return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== expectedBytes * 2) return null;
  return hex.match(/.{2}/g)?.join(':') ?? null;
};

const normalizeSha1 = (raw) => normalizeHexColon(raw, 20);
const normalizeSha256 = (raw) => normalizeHexColon(raw, 32);

const readKeystoreCert = (ksPath, storepass = 'android', alias = '') => {
  if (!ksPath || !fs.existsSync(ksPath) || !storepass) return null;
  try {
    const args = ['-list', '-v', '-keystore', ksPath, '-storepass', storepass];
    if (alias) args.push('-alias', alias);
    const output = execFileSync('keytool', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const sha1Match = /\bSHA1:\s*([0-9A-Fa-f:]{59})/.exec(output);
    const sha256Match = /\bSHA256:\s*([0-9A-Fa-f:]{95})/.exec(output);
    const sha1 = sha1Match ? normalizeHexColon(sha1Match[1], 20) : null;
    const sha256 = sha256Match ? normalizeHexColon(sha256Match[1], 32) : null;
    if (sha1 || sha256) return { sha1, sha256, tool: 'keytool' };
  } catch {
    // Fallback to OpenSSL + Node crypto.X509Certificate
  }
  try {
    const pkcsOut = execFileSync(
      'openssl',
      ['pkcs12', '-in', ksPath, '-nokeys', '-passin', `pass:${storepass}`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const blocks = pkcsOut.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
    for (const pem of blocks) {
      const cert = new crypto.X509Certificate(pem);
      const sha1 = normalizeHexColon(cert.fingerprint, 20);
      const sha256 = normalizeHexColon(cert.fingerprint256, 32);
      if (sha1 || sha256) return { sha1, sha256, tool: 'openssl-x509' };
    }
  } catch {
    // ignore unreadable keystore
  }
  return null;
};

let capAppId = '';
let fbConfig = null;
let matchedGsAndroidSha1Hashes = [];
let activeKeystoreCert = null;

// 0. Inspect project debug.keystore & .gitignore tracking
const projectDebugKs = path.join(rootDir, 'debug.keystore');
const homeDebugKs = path.join(os.homedir(), '.android', 'debug.keystore');
const gitignorePath = path.join(rootDir, '.gitignore');
check(
  fs.existsSync(projectDebugKs),
  'Project root debug.keystore exists',
  'Project root debug.keystore is missing — run `npm run mobile:ensure:keystore` to create it'
);
if (fs.existsSync(projectDebugKs)) {
  if (fs.existsSync(gitignorePath)) {
    const gi = fs.readFileSync(gitignorePath, 'utf8');
    check(
      gi.split(/\r?\n/).some((line) => line.trim() === '!debug.keystore'),
      '.gitignore explicitly tracks unified debug.keystore (!debug.keystore)',
      '.gitignore blocks debug.keystore via *.keystore — add !debug.keystore to prevent CI SHA-1 mismatch'
    );
  }
  const projectCert = readKeystoreCert(projectDebugKs, 'android', 'androiddebugkey');
  check(
    Boolean(projectCert?.sha1 && projectCert?.sha256),
    `Project debug.keystore verified (SHA-1=${projectCert?.sha1}, SHA-256=${projectCert?.sha256})`,
    'Failed to inspect X.509 fingerprints from project debug.keystore'
  );
  if (fs.existsSync(homeDebugKs)) {
    const homeCert = readKeystoreCert(homeDebugKs, 'android', 'androiddebugkey');
    if (homeCert?.sha1 && projectCert?.sha1) {
      check(
        homeCert.sha1 === projectCert.sha1,
        `~/.android/debug.keystore SHA-1 matches project debug.keystore (${projectCert.sha1})`,
        `~/.android/debug.keystore SHA-1 (${homeCert.sha1}) differs from project debug.keystore (${projectCert.sha1}) — run \`npm run mobile:ensure:keystore\` to sync`
      );
    }
  }
  activeKeystoreCert = projectCert ? { source: 'project-debug', ...projectCert } : null;
}

const envKsPath = (process.env.ANDROID_KEYSTORE_PATH || '').trim();
if (envKsPath) {
  const resolvedEnvKs = path.isAbsolute(envKsPath) ? envKsPath : path.resolve(rootDir, envKsPath);
  const envCert = readKeystoreCert(
    resolvedEnvKs,
    (process.env.ANDROID_KEYSTORE_PASSWORD || '').trim(),
    (process.env.ANDROID_KEY_ALIAS || '').trim()
  );
  if (envCert) {
    activeKeystoreCert = { source: 'release-env', ...envCert };
  }
}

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
      Boolean(fbConfig.projectId && fbConfig.authDomain && fbConfig.appId && fbConfig.firestoreDatabaseId),
      `Firebase web config valid (${fbConfig.projectId}, db=${fbConfig.firestoreDatabaseId}, authDomain=${fbConfig.authDomain})`,
      'firebase-applet-config.json missing projectId, authDomain, firestoreDatabaseId, or appId'
    );
    check(
      validClientId,
      `Firebase Web OAuth Client ID valid (${fbConfig.oAuthClientId})`,
      'firebase-applet-config.json oAuthClientId is missing or invalid'
    );
    if (fs.existsSync(capPath)) {
      const cap = JSON.parse(fs.readFileSync(capPath, 'utf8'));
      const allowNav = Array.isArray(cap.server?.allowNavigation) ? cap.server.allowNavigation : [];
      check(
        allowNav.includes(fbConfig.authDomain) && allowNav.includes(`${fbConfig.projectId}.web.app`),
        `Capacitor allowNavigation includes Firebase Auth domains (${fbConfig.authDomain}, ${fbConfig.projectId}.web.app)`,
        `capacitor.config.json server.allowNavigation should include ${fbConfig.authDomain} and ${fbConfig.projectId}.web.app`
      );
    }
    const indexHtmlPath = path.join(rootDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      const html = fs.readFileSync(indexHtmlPath, 'utf8');
      check(
        html.includes(`content="${fbConfig.projectId}"`) &&
          html.includes(`content="${fbConfig.firestoreDatabaseId}"`) &&
          html.includes(`content="${fbConfig.authDomain}"`),
        'index.html Firebase meta tags synced with firebase-applet-config.json',
        'index.html Firebase meta tags differ from firebase-applet-config.json'
      );
    }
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
    matchedGsAndroidSha1Hashes = validSha1Clients.map((o) =>
      o.android_info.certificate_hash.trim().toUpperCase()
    );
    check(
      androidClients.length === validSha1Clients.length,
      validSha1Clients.length > 0
        ? `google-services.json contains ${validSha1Clients.length} valid Android SHA-1 OAuth certificate(s)`
        : 'google-services.json SHA-1 entries structurally valid',
      'google-services.json contains an invalid Android client_type=1 SHA-1 certificate_hash'
    );
    if (matchedGsAndroidSha1Hashes.length > 0 && activeKeystoreCert?.sha1) {
      const bareActiveSha1 = activeKeystoreCert.sha1.replace(/:/g, '');
      check(
        matchedGsAndroidSha1Hashes.includes(bareActiveSha1),
        `Active keystore (${activeKeystoreCert.source}) SHA-1 matches google-services.json (${activeKeystoreCert.sha1})`,
        `External google-services.json registers SHA-1 [${matchedGsAndroidSha1Hashes.join(', ')}] while fallback ${activeKeystoreCert.source} uses ${bareActiveSha1} (provide ANDROID_DEBUG_KEYSTORE_BASE64 / ANDROID_KEYSTORE_BASE64 in CI to match)`,
        activeKeystoreCert.source === 'release-env' ? 'error' : 'warn'
      );
    } else {
      check(
        validSha1Clients.length > 0,
        'Native Android SHA-1 OAuth client (client_type=1) present in google-services.json',
        `Web OAuth client (type 3) synced; if enabling native Google Sign-In, register SHA-1 ${activeKeystoreCert?.sha1 || '(project debug.keystore)'} in Firebase Console and re-download google-services.json`,
        'info'
      );
    }
  } catch (err) {
    errors.push(`Failed parsing google-services.json: ${err.message}`);
  }
} else {
  warnings.push('google-services.json not found in project root');
}

// 4. Verify configure-android.mjs & CI workflow enforce unified debug.keystore, v1-v4 signing, TLS, Firebase BoM, and OAuth deep links
const androidScript = path.join(rootDir, 'scripts', 'configure-android.mjs');
if (fs.existsSync(androidScript)) {
  const src = fs.readFileSync(androidScript, 'utf8');
  check(
    src.includes('signingConfigs') &&
      src.includes('enableV1Signing') &&
      src.includes('enableV2Signing') &&
      src.includes('enableV3Signing') &&
      !src.includes('v1SigningEnabled') &&
      src.includes('../debug.keystore'),
    'Android Gradle script configures AGP-modern v1-v4 APK/AAB signing with unified project debug.keystore',
    'scripts/configure-android.mjs missing modern enableV1Signing-V4 flags or ../debug.keystore wiring'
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
  check(
    src.includes('sha1Fingerprints') &&
      src.includes('android_signing_sha1') &&
      src.includes('redirectUris'),
    'Android build script embeds complete SHA-1/SHA-256 fingerprints & OAuth redirect URIs into Android resources & assets',
    'scripts/configure-android.mjs is missing SHA-1 resource/asset embedding'
  );
} else {
  errors.push('scripts/configure-android.mjs is missing');
}

const ciWorkflowPath = path.join(rootDir, '.github', 'workflows', 'deno.yml');
if (fs.existsSync(ciWorkflowPath)) {
  const wfSrc = fs.readFileSync(ciWorkflowPath, 'utf8');
  check(
    !wfSrc.includes('~/.android/debug.keystore\n') &&
      !wfSrc.includes('::warning::debug.keystore not found') &&
      wfSrc.includes('ensure-debug-keystore.mjs'),
    'CI Android workflow ensures & syncs unified debug.keystore without warnings or stale cache drift',
    'CI workflow should run ensure-debug-keystore.mjs without debug.keystore warnings or ~/.android cache drift'
  );
  check(
    wfSrc.includes('android/app/google-services.json') && wfSrc.includes('signing-fingerprints.json'),
    'CI Android workflow validates google-services.json path & APK SHA-1/SHA-256 fingerprint match',
    '.github/workflows/deno.yml should verify android/app/google-services.json and signing-fingerprints.json'
  );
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

// 6. Validate configured ANDROID_SHA1_CERT_FINGERPRINTS, ANDROID_SHA256_CERT_FINGERPRINTS & .env.example alignment
const envSha1Raw = (process.env.ANDROID_SHA1_CERT_FINGERPRINTS || '').trim();
if (envSha1Raw) {
  const tokens = envSha1Raw.split(/[\s,;]+/).filter(Boolean);
  const normalized = tokens.map(normalizeSha1);
  check(
    tokens.length > 0 && normalized.every(Boolean),
    `ANDROID_SHA1_CERT_FINGERPRINTS valid (${normalized.length} SHA-1 fingerprint(s))`,
    'ANDROID_SHA1_CERT_FINGERPRINTS contains an invalid SHA-1 fingerprint (must be 40 hex chars / 20 colon-hex bytes)'
  );
}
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
const envExamplePath = path.join(rootDir, '.env.example');
if (fs.existsSync(envExamplePath) && activeKeystoreCert?.source === 'project-debug' && activeKeystoreCert?.sha256) {
  const envExampleSrc = fs.readFileSync(envExamplePath, 'utf8');
  const matchDebugSha1 = /^ANDROID_DEBUG_SHA1_FINGERPRINT=(.+)$/m.exec(envExampleSrc);
  const matchMultiSha1 = /^ANDROID_SHA1_CERT_FINGERPRINTS=(.+)$/m.exec(envExampleSrc);
  const exampleSha1 = matchDebugSha1 ? normalizeSha1(matchDebugSha1[1].trim()) : null;
  const exampleMultiSha1List = (matchMultiSha1?.[1] || '')
    .split(/[\s,;]+/)
    .map(normalizeSha1)
    .filter(Boolean);
  const debugSha1Covered =
    Boolean(activeKeystoreCert.sha1) &&
    (exampleSha1 === activeKeystoreCert.sha1 || exampleMultiSha1List.includes(activeKeystoreCert.sha1));
  const gsSha1NormalizedList = matchedGsAndroidSha1Hashes.map(normalizeSha1).filter(Boolean);
  const gsSha1Covered =
    gsSha1NormalizedList.length === 0 ||
    gsSha1NormalizedList.every((h) => exampleSha1 === h || exampleMultiSha1List.includes(h));
  check(
    Boolean(exampleSha1 && debugSha1Covered && gsSha1Covered),
    `\.env.example covers debug.keystore SHA-1 (${activeKeystoreCert.sha1})${gsSha1NormalizedList.length ? ` & google-services SHA-1 (${gsSha1NormalizedList.join(', ')})` : ''}`,
    '.env.example must define valid ANDROID_DEBUG_SHA1_FINGERPRINT and include debug.keystore + google-services SHA-1 in ANDROID_SHA1_CERT_FINGERPRINTS'
  );

  const matchDebugSha256 = /^ANDROID_DEBUG_SHA256_FINGERPRINT=(.+)$/m.exec(envExampleSrc);
  const matchMultiSha256 = /^ANDROID_SHA256_CERT_FINGERPRINTS=(.+)$/m.exec(envExampleSrc);
  const exampleSha256 = matchDebugSha256 ? normalizeSha256(matchDebugSha256[1].trim()) : null;
  const exampleMultiList = (matchMultiSha256?.[1] || '')
    .split(/[\s,;]+/)
    .map(normalizeSha256)
    .filter(Boolean);
  const debugCovered =
    exampleSha256 === activeKeystoreCert.sha256 ||
    exampleMultiList.includes(activeKeystoreCert.sha256);
  check(
    Boolean(exampleSha256 && debugCovered),
    exampleSha256 === activeKeystoreCert.sha256
      ? `.env.example ANDROID_DEBUG_SHA256_FINGERPRINT matches debug.keystore (${activeKeystoreCert.sha256})`
      : `.env.example registers external SHA-256 (${exampleSha256}) alongside debug.keystore (${activeKeystoreCert.sha256})`,
    `.env.example must define valid ANDROID_DEBUG_SHA256_FINGERPRINT and include debug.keystore (${activeKeystoreCert.sha256}) in ANDROID_SHA256_CERT_FINGERPRINTS`
  );
}

// 7. Verify generated Android manifest, signing-fingerprints.json & synced google-services.json when present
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
  const fpReportPath = path.join(rootDir, 'android', 'signing-fingerprints.json');
  const fpAssetPath = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'signing-fingerprints.json');
  check(
    fs.existsSync(fpReportPath) && fs.existsSync(fpAssetPath),
    'android/signing-fingerprints.json and APK asset copy verified',
    'signing-fingerprints.json missing; run `node scripts/configure-android.mjs`'
  );
} else {
  infos.push('android/ directory will be generated on Capacitor CI build');
}

for (const msg of passed) console.log(`PASS: ${msg}`);
for (const msg of infos) console.log(`INFO: ${msg}`);
for (const msg of warnings) console.warn(`WARN: ${msg}`);
for (const msg of errors) console.error(`FAIL: ${msg}`);

if (errors.length > 0) {
  process.exit(1);
}
