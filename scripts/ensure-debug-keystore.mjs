import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const projectDebugKsPath = path.join(rootDir, 'debug.keystore');
const homeAndroidDir = path.join(os.homedir(), '.android');
const homeDebugKsPath = path.join(homeAndroidDir, 'debug.keystore');

const normalizeHexColon = (raw, expectedBytes) => {
  if (typeof raw !== 'string') return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== expectedBytes * 2) return null;
  return hex.match(/.{2}/g)?.join(':') ?? null;
};

export const inspectDebugKeystore = (ksPath) => {
  if (!ksPath || !fs.existsSync(ksPath)) return null;
  try {
    const out = execFileSync(
      'keytool',
      ['-list', '-v', '-keystore', ksPath, '-storepass', 'android', '-alias', 'androiddebugkey'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const sha1Match = /\bSHA1:\s*([0-9A-Fa-f:]{59})/.exec(out);
    const sha256Match = /\bSHA256:\s*([0-9A-Fa-f:]{95})/.exec(out);
    const sha1 = sha1Match ? normalizeHexColon(sha1Match[1], 20) : null;
    const sha256 = sha256Match ? normalizeHexColon(sha256Match[1], 32) : null;
    if (sha1 || sha256) return { sha1, sha256, tool: 'keytool' };
  } catch {
    // keytool unavailable or keystore unreadable via keytool; fallback to OpenSSL
  }

  try {
    const pkcsOut = execFileSync(
      'openssl',
      ['pkcs12', '-in', ksPath, '-nokeys', '-passin', 'pass:android'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const blocks =
      pkcsOut.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
    for (const pem of blocks) {
      const cert = new crypto.X509Certificate(pem);
      const sha1 = normalizeHexColon(cert.fingerprint, 20);
      const sha256 = normalizeHexColon(cert.fingerprint256, 32);
      if (sha1 || sha256) return { sha1, sha256, tool: 'openssl-x509' };
    }
  } catch {
    // keystore missing or invalid
  }
  return null;
};

const generateDebugKeystore = (targetPath) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cvsu-debug-ks-'));
  try {
    try {
      execFileSync(
        'keytool',
        [
          '-genkeypair',
          '-v',
          '-keystore',
          targetPath,
          '-storetype',
          'PKCS12',
          '-storepass',
          'android',
          '-alias',
          'androiddebugkey',
          '-keypass',
          'android',
          '-keyalg',
          'RSA',
          '-keysize',
          '2048',
          '-validity',
          '10000',
          '-dname',
          'CN=Android Debug,O=Android,C=US',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      return 'keytool';
    } catch {
      // Fallback to OpenSSL PKCS12 generation when keytool/JDK is absent
      const keyPath = path.join(tmpDir, 'debug.key.pem');
      const certPath = path.join(tmpDir, 'debug.cert.pem');
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-sha256',
          '-days',
          '10000',
          '-nodes',
          '-keyout',
          keyPath,
          '-out',
          certPath,
          '-subj',
          '/C=US/O=Android/CN=Android Debug',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      execFileSync(
        'openssl',
        [
          'pkcs12',
          '-export',
          '-in',
          certPath,
          '-inkey',
          keyPath,
          '-name',
          'androiddebugkey',
          '-passout',
          'pass:android',
          '-out',
          targetPath,
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      return 'openssl';
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
};

export function ensureProjectDebugKeystore() {
  let action = 'verified-existing';
  const b64Secret = (process.env.ANDROID_DEBUG_KEYSTORE_BASE64 || '').trim();
  if (b64Secret) {
    const tmpDecoded = path.join(os.tmpdir(), `cvsu-decoded-debug-${Date.now()}.keystore`);
    try {
      fs.writeFileSync(tmpDecoded, Buffer.from(b64Secret, 'base64'));
      const decodedCert = inspectDebugKeystore(tmpDecoded);
      if (decodedCert?.sha1) {
        fs.copyFileSync(tmpDecoded, projectDebugKsPath);
        action = 'restored-from-secret';
      }
    } finally {
      fs.rmSync(tmpDecoded, { force: true });
    }
  }

  let cert = inspectDebugKeystore(projectDebugKsPath);
  if (!cert?.sha1) {
    fs.rmSync(projectDebugKsPath, { force: true });
    const genTool = generateDebugKeystore(projectDebugKsPath);
    cert = inspectDebugKeystore(projectDebugKsPath);
    if (!cert?.sha1) {
      throw new Error('Failed to generate or validate project debug.keystore.');
    }
    action = `generated-via-${genTool}`;
  }

  let homeSynced = false;
  const homeCert = inspectDebugKeystore(homeDebugKsPath);
  if (!homeCert?.sha1 || homeCert.sha1 !== cert.sha1) {
    fs.mkdirSync(homeAndroidDir, { recursive: true });
    fs.copyFileSync(projectDebugKsPath, homeDebugKsPath);
    homeSynced = true;
  }

  return {
    action,
    homeSynced,
    path: projectDebugKsPath,
    homePath: homeDebugKsPath,
    sha1: cert.sha1,
    sha256: cert.sha256,
    tool: cert.tool,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const result = ensureProjectDebugKeystore();
  console.log(
    `[ensure-debug-keystore] ${result.action} · SHA-1=${result.sha1} · SHA-256=${result.sha256} · homeSynced=${result.homeSynced}`
  );
}
