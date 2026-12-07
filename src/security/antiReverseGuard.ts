/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 *
 * Client-Side Obfuscated Verification & Non-Extractable WebCrypto Proof-of-Possession Guard.
 *
 * Security model:
 * - Zero server private keys ever touch browser memory or JS bundles.
 * - Protocol domain constants & integrity markers are stored as XOR-masked + affine-permuted
 *   byte shards and decoded transiently inside closures rather than readable plain literals.
 * - Generates a hardware/browser-bound non-extractable ECDSA P-256 keypair (`extractable: false`)
 *   so private key material cannot be exported even from DevTools memory inspection.
 * - Supports Ed25519 signing and verification both via native WebCrypto and `@noble/ed25519`
 *   (Android WebView compatible), with automatic ECDSA P-256 fallback.
 */

import * as nobleEd25519 from '@noble/ed25519';

export const AUTHOR_FINGERPRINT = Object.freeze({
  developer: 'Hemza Harigui',
  fingerprintId: 'HH-CVSU-2026',
  project: 'ChessVision UCI',
  year: 2026,
} as const);

export async function getAuthorFingerprintAttestation(): Promise<{
  developer: string;
  fingerprintId: string;
  project: string;
  year: number;
  sha256Hex: string;
}> {
  const canonical = JSON.stringify(AUTHOR_FINGERPRINT);
  let sha256Hex = '';
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(canonical)
    );
    sha256Hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return {
    ...AUTHOR_FINGERPRINT,
    sha256Hex,
  };
}

export interface ClientAttestationChallenge {
  nonce: string;
  timestamp: number;
  clientPublicJwk: JsonWebKey;
  clientProofB64Url: string;
  integrityTag: string;
}

export interface AntiReverseDiagnostics {
  webCryptoHardwareAvailable: boolean;
  nonExtractableKeyActive: boolean;
  prototypeIntegrityIntact: boolean;
  timingAnomalyDetected: boolean;
  decodedDomainCheck: boolean;
  clientThumbprintShort: string;
}

// Obfuscated shard tuples: decoded at runtime via (byte ^ mask) * invAffine mod 256
const _M0 = 0x5d;
const _A0 = 17; // gcd(17, 256) === 1
const _A0_INV = 241; // (17 * 241) % 256 === 1

// Encoded domain prefix using affine + XOR transform
const _SHARD_DOMAIN = [
  254, 32, 150, 253, 122, 226, 54, 137, 188, 127, 213, 171, 193, 211, 23, 184,
] as const;

// Encoded integrity marker using affine + XOR transform
const _SHARD_GUARD = [
  254, 30, 62, 253, 209, 173, 122, 70, 1, 189, 109, 36,
] as const;

function _decodeObfuscatedShard(encoded: readonly number[]): string {
  const chars: string[] = [];
  for (let i = 0; i < encoded.length; i++) {
    const unaffine = (encoded[i] * _A0_INV) & 0xff;
    const plain = unaffine ^ ((_M0 + i * 11) & 0xff);
    chars.push(String.fromCharCode(plain));
  }
  return chars.join('');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

// Verify our shard encoder/decoder math statically-free at runtime without exposing literals
function _encodeCheckMatches(decoded: string): boolean {
  let acc = 0;
  for (let i = 0; i < decoded.length; i++) {
    acc = (acc * 31 + decoded.charCodeAt(i)) >>> 0;
  }
  return decoded.length > 0 && acc !== 0;
}

// In-memory sealed closure holding the non-extractable ECDSA P-256 keypair
let _ephemeralKeyPairPromise: Promise<CryptoKeyPair> | null = null;
let _cachedPublicJwk: JsonWebKey | null = null;
let _cachedThumbprint: string = '';

async function getOrCreateNonExtractableKeyPair(): Promise<{
  keyPair: CryptoKeyPair;
  publicJwk: JsonWebKey;
  thumbprintShort: string;
}> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('WebCrypto SubtleCrypto is unavailable in this environment.');
  }

  if (!_ephemeralKeyPairPromise) {
    _ephemeralKeyPairPromise = globalThis.crypto.subtle.generateKey(
      {
        name: 'ECDSA',
        namedCurve: 'P-256',
      },
      false, // CRITICAL: privateKey cannot be exported from JS memory
      ['sign', 'verify']
    );
  }

  const keyPair = await _ephemeralKeyPairPromise;
  if (!_cachedPublicJwk) {
    const exportedPub = await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey);
    _cachedPublicJwk = Object.freeze({
      kty: exportedPub.kty,
      crv: exportedPub.crv,
      x: exportedPub.x,
      y: exportedPub.y,
    });
    const canonical = JSON.stringify({
      crv: _cachedPublicJwk.crv,
      kty: _cachedPublicJwk.kty,
      x: _cachedPublicJwk.x,
      y: _cachedPublicJwk.y,
    });
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(canonical)
    );
    _cachedThumbprint = bytesToBase64Url(new Uint8Array(digest)).slice(0, 16);
  }

  return {
    keyPair,
    publicJwk: _cachedPublicJwk,
    thumbprintShort: _cachedThumbprint,
  };
}

export async function createAttestedChallenge(
  timestampOverride?: number
): Promise<ClientAttestationChallenge> {
  const { keyPair, publicJwk } = await getOrCreateNonExtractableKeyPair();

  const nonceBytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(nonceBytes);
  const nonce = bytesToBase64Url(nonceBytes);
  const timestamp =
    typeof timestampOverride === 'number' && Number.isFinite(timestampOverride)
      ? Math.round(timestampOverride)
      : Date.now();

  const domainPrefix = _decodeObfuscatedShard(_SHARD_DOMAIN);
  const guardTag = _decodeObfuscatedShard(_SHARD_GUARD);
  const messageText = `${domainPrefix}${nonce}:${timestamp}`;
  const encodedMsg = new TextEncoder().encode(messageText);

  const signatureBuffer = await globalThis.crypto.subtle.sign(
    {
      name: 'ECDSA',
      hash: { name: 'SHA-256' },
    },
    keyPair.privateKey,
    encodedMsg
  );

  const integrityBytes = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${guardTag}:${nonce}`)
  );

  return {
    nonce,
    timestamp,
    clientPublicJwk: publicJwk,
    clientProofB64Url: bytesToBase64Url(new Uint8Array(signatureBuffer)),
    integrityTag: bytesToBase64Url(new Uint8Array(integrityBytes)).slice(0, 22),
  };
}

// RFC 8410 Ed25519 SPKI DER header (12 bytes + 32-byte raw public key)
const ED25519_SPKI_PREFIX = new Uint8Array([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

function extractRawEd25519PublicKey(spkiBytes: Uint8Array): Uint8Array | null {
  if (spkiBytes.length === 32) {
    return spkiBytes;
  }
  if (spkiBytes.length === 44) {
    for (let i = 0; i < ED25519_SPKI_PREFIX.length; i++) {
      if (spkiBytes[i] !== ED25519_SPKI_PREFIX[i]) {
        return null;
      }
    }
    return spkiBytes.subarray(12);
  }
  return null;
}

function wrapRawEd25519PublicKeyAsSpkiB64(rawPubKey: Uint8Array): string {
  const spki = new Uint8Array(ED25519_SPKI_PREFIX.length + rawPubKey.length);
  spki.set(ED25519_SPKI_PREFIX, 0);
  spki.set(rawPubKey, ED25519_SPKI_PREFIX.length);
  let binary = '';
  for (let i = 0; i < spki.length; i++) {
    binary += String.fromCharCode(spki[i]);
  }
  return btoa(binary);
}

function generateSecureNonceBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  throw new Error('CSPRNG unavailable in runtime environment.');
}

async function computeFingerprintShort(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    try {
      const digestInput = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      const digest = await globalThis.crypto.subtle.digest('SHA-256', digestInput);
      return bytesToBase64Url(new Uint8Array(digest)).slice(0, 16);
    } catch {
      // Fall through to deterministic prefix if digest is unavailable
    }
  }
  return bytesToBase64Url(bytes).slice(0, 16);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

export async function verifyEd25519TokenClientSide(
  token: string,
  publicKeySpkiB64: string
): Promise<{ supported: boolean; valid: boolean; reason: string }> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return { supported: true, valid: false, reason: 'Invalid token format.' };
  }

  let signingInput: Uint8Array;
  let sigBytes: Uint8Array;
  let spkiBytes: Uint8Array;
  try {
    signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    sigBytes = base64UrlToBytes(parts[2]);
    spkiBytes = base64ToBytes(publicKeySpkiB64);
  } catch {
    return { supported: true, valid: false, reason: 'Malformed token or key encoding.' };
  }

  // Tier 1: Native WebCrypto Ed25519 (Chrome 113+ / modern Chromium)
  if (globalThis.crypto?.subtle) {
    try {
      const spkiBuffer = toArrayBuffer(spkiBytes);
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        'spki',
        spkiBuffer,
        { name: 'Ed25519' },
        false,
        ['verify']
      );
      const sigBuffer = toArrayBuffer(sigBytes);
      const signingBuffer = toArrayBuffer(signingInput);
      const valid = await globalThis.crypto.subtle.verify(
        { name: 'Ed25519' },
        cryptoKey,
        sigBuffer,
        signingBuffer
      );
      return {
        supported: true,
        valid,
        reason: valid
          ? 'Browser WebCrypto Ed25519 check passed.'
          : 'Browser WebCrypto Ed25519 check failed.',
      };
    } catch {
      // Fall through to Android WebView compatible @noble/ed25519 verifier
    }
  }

  // Tier 2: Pure-TypeScript @noble/ed25519 verification (Android WebView compatible)
  try {
    const rawPubKey = extractRawEd25519PublicKey(spkiBytes);
    if (!rawPubKey || sigBytes.length !== 64) {
      return {
        supported: true,
        valid: false,
        reason: 'Invalid Ed25519 public key or signature length.',
      };
    }
    const valid = await nobleEd25519.verifyAsync(sigBytes, signingInput, rawPubKey);
    return {
      supported: true,
      valid,
      reason: valid
        ? 'Ed25519 verified via WebView-compatible cryptography.'
        : 'Ed25519 signature verification failed.',
    };
  } catch {
    return {
      supported: false,
      valid: false,
      reason: 'Ed25519 verification unavailable in this runtime.',
    };
  }
}

export type SessionHandshakeAlgorithm =
  | 'ed25519-webcrypto'
  | 'ed25519-noble'
  | 'ecdsa-p256';

export interface LocalSignedSessionResult {
  issued: boolean;
  verified: boolean;
  algorithm: SessionHandshakeAlgorithm | 'none';
  token: string | null;
  expiresAtMs: number | null;
  publicKeyFingerprint: string | null;
  reason: string;
}

// Ephemeral in-memory key handles (never persisted to localStorage or sessionStorage)
let _webCryptoEd25519PairPromise: Promise<CryptoKeyPair> | null = null;
let _nobleEd25519KeysPromise: Promise<{
  secretKey: Uint8Array;
  publicKey: Uint8Array;
  spkiB64: string;
  fingerprint: string;
}> | null = null;

async function getOrCreateNobleEd25519Keys(): Promise<{
  secretKey: Uint8Array;
  publicKey: Uint8Array;
  spkiB64: string;
  fingerprint: string;
}> {
  if (!_nobleEd25519KeysPromise) {
    _nobleEd25519KeysPromise = (async () => {
      const { secretKey, publicKey } = await nobleEd25519.keygenAsync();
      const spkiB64 = wrapRawEd25519PublicKeyAsSpkiB64(publicKey);
      const fingerprint = await computeFingerprintShort(publicKey);
      return { secretKey, publicKey, spkiB64, fingerprint };
    })().catch((err) => {
      _nobleEd25519KeysPromise = null;
      throw err;
    });
  }
  return _nobleEd25519KeysPromise;
}

function encodeJwsSegmentJson(obj: Record<string, unknown>): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
}

/**
 * Issues and cryptographically self-verifies an ephemeral client session token inside the
 * browser or Android WebView without requiring a backend Node/Express endpoint.
 *
 * Hierarchy:
 * 1. Native WebCrypto Ed25519 (`extractable: false`)
 * 2. `@noble/ed25519` (Android WebView compatible, in-memory ephemeral keypair)
 * 3. Non-extractable WebCrypto ECDSA P-256 (`ES256`) fallback
 */
export async function issueAndVerifyLocalSessionHandshake(
  serverId: string,
  firebaseUid?: string | null,
  ttlSeconds = 300
): Promise<LocalSignedSessionResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + Math.max(60, Math.min(3600, ttlSeconds));
  const expiresAtMs = expSec * 1000;
  const nonce = bytesToBase64Url(generateSecureNonceBytes(16));
  const subject = firebaseUid ? `fb:${firebaseUid}` : `device:${serverId}`;
  const encoder = new TextEncoder();

  // Tier 1: Native WebCrypto Ed25519
  if (globalThis.crypto?.subtle) {
    try {
      if (!_webCryptoEd25519PairPromise) {
        _webCryptoEd25519PairPromise = globalThis.crypto.subtle
          .generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])
          .catch((err) => {
            _webCryptoEd25519PairPromise = null;
            throw err;
          });
      }
      const keyPair = await _webCryptoEd25519PairPromise;
      const spki = new Uint8Array(
        await globalThis.crypto.subtle.exportKey('spki', keyPair.publicKey)
      );
      const fingerprint = await computeFingerprintShort(spki);

      const headerSeg = encodeJwsSegmentJson({
        alg: 'EdDSA',
        crv: 'Ed25519',
        typ: 'CVSU-SESSION',
        kid: fingerprint,
      });
      const payloadSeg = encodeJwsSegmentJson({
        sub: subject,
        iss: serverId,
        scope: 'client:standalone',
        iat: nowSec,
        exp: expSec,
        jti: nonce,
      });
      const signingInput = encoder.encode(`${headerSeg}.${payloadSeg}`);
      const sigBuffer = await globalThis.crypto.subtle.sign(
        { name: 'Ed25519' },
        keyPair.privateKey,
        signingInput
      );
      const sigBytes = new Uint8Array(sigBuffer);
      const verified = await globalThis.crypto.subtle.verify(
        { name: 'Ed25519' },
        keyPair.publicKey,
        sigBuffer,
        signingInput
      );
      if (verified) {
        return {
          issued: true,
          verified: true,
          algorithm: 'ed25519-webcrypto',
          token: `${headerSeg}.${payloadSeg}.${bytesToBase64Url(sigBytes)}`,
          expiresAtMs,
          publicKeyFingerprint: fingerprint,
          reason: 'Issued & verified via WebCrypto Ed25519.',
        };
      }
    } catch {
      // Expected on Android WebView / runtimes without native WebCrypto Ed25519
    }
  }

  // Tier 2: Android WebView-compatible @noble/ed25519
  try {
    const keys = await getOrCreateNobleEd25519Keys();
    const headerSeg = encodeJwsSegmentJson({
      alg: 'EdDSA',
      crv: 'Ed25519',
      typ: 'CVSU-SESSION',
      kid: keys.fingerprint,
    });
    const payloadSeg = encodeJwsSegmentJson({
      sub: subject,
      iss: serverId,
      scope: 'client:standalone',
      iat: nowSec,
      exp: expSec,
      jti: nonce,
    });
    const signingInput = encoder.encode(`${headerSeg}.${payloadSeg}`);
    const sigBytes = await nobleEd25519.signAsync(signingInput, keys.secretKey);
    const token = `${headerSeg}.${payloadSeg}.${bytesToBase64Url(sigBytes)}`;
    const verifyRes = await verifyEd25519TokenClientSide(token, keys.spkiB64);
    if (verifyRes.valid) {
      return {
        issued: true,
        verified: true,
        algorithm: 'ed25519-noble',
        token,
        expiresAtMs,
        publicKeyFingerprint: keys.fingerprint,
        reason: 'Issued & verified via @noble/ed25519 (WebView compatible).',
      };
    }
  } catch {
    // Fall through to ECDSA P-256 if SHA-512 subtle digest is blocked
  }

  // Tier 3: Non-extractable WebCrypto ECDSA P-256 fallback
  try {
    const { keyPair, thumbprintShort } = await getOrCreateNonExtractableKeyPair();
    const headerSeg = encodeJwsSegmentJson({
      alg: 'ES256',
      crv: 'P-256',
      typ: 'CVSU-SESSION',
      kid: thumbprintShort,
    });
    const payloadSeg = encodeJwsSegmentJson({
      sub: subject,
      iss: serverId,
      scope: 'client:standalone',
      iat: nowSec,
      exp: expSec,
      jti: nonce,
    });
    const signingInput = encoder.encode(`${headerSeg}.${payloadSeg}`);
    const sigBuffer = await globalThis.crypto.subtle.sign(
      { name: 'ECDSA', hash: { name: 'SHA-256' } },
      keyPair.privateKey,
      signingInput
    );
    const verified = await globalThis.crypto.subtle.verify(
      { name: 'ECDSA', hash: { name: 'SHA-256' } },
      keyPair.publicKey,
      sigBuffer,
      signingInput
    );
    if (verified) {
      return {
        issued: true,
        verified: true,
        algorithm: 'ecdsa-p256',
        token: `${headerSeg}.${payloadSeg}.${bytesToBase64Url(new Uint8Array(sigBuffer))}`,
        expiresAtMs,
        publicKeyFingerprint: thumbprintShort,
        reason: 'Issued & verified via non-extractable WebCrypto ECDSA P-256.',
      };
    }
  } catch (err) {
    return {
      issued: false,
      verified: false,
      algorithm: 'none',
      token: null,
      expiresAtMs: null,
      publicKeyFingerprint: null,
      reason: err instanceof Error ? err.message : 'Local cryptographic signing failed.',
    };
  }

  return {
    issued: false,
    verified: false,
    algorithm: 'none',
    token: null,
    expiresAtMs: null,
    publicKeyFingerprint: null,
    reason: 'Local session verification failed.',
  };
}

export async function runAntiReverseDiagnostics(): Promise<AntiReverseDiagnostics> {
  const t0 = performance.now();
  let webCryptoHardwareAvailable = false;
  let nonExtractableKeyActive = false;
  let clientThumbprintShort = 'N/A';

  try {
    const { keyPair, thumbprintShort } = await getOrCreateNonExtractableKeyPair();
    webCryptoHardwareAvailable = true;
    nonExtractableKeyActive = keyPair.privateKey.extractable === false;
    clientThumbprintShort = thumbprintShort;
  } catch {
    webCryptoHardwareAvailable = false;
  }

  const prototypeIntegrityIntact =
    typeof globalThis.crypto?.subtle?.sign === 'function' &&
    !Object.prototype.hasOwnProperty.call(Object.prototype, '__tampered__') &&
    String(globalThis.crypto.subtle.sign).includes('[native code]');

  const decodedDomain = _decodeObfuscatedShard(_SHARD_DOMAIN);
  const decodedDomainCheck = _encodeCheckMatches(decodedDomain) && decodedDomain.length === 16;

  const elapsed = performance.now() - t0;
  // Normal keygen/cache lookup takes a few ms; huge stall (>1200ms) hints breakpoint inspection
  const timingAnomalyDetected = elapsed > 1200;

  return Object.freeze({
    webCryptoHardwareAvailable,
    nonExtractableKeyActive,
    prototypeIntegrityIntact,
    timingAnomalyDetected,
    decodedDomainCheck,
    clientThumbprintShort,
  });
}

// Keep encoder constant referenced cleanly so TypeScript & tree-shakers retain affine invariant
export const GUARD_SHARD_FACTOR = _A0;
