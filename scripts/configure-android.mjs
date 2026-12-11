import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ensureProjectDebugKeystore } from './ensure-debug-keystore.mjs';

const rootDir = process.cwd();
const androidMainDir = path.join(rootDir, 'android', 'app', 'src', 'main');
const manifestPath = path.join(androidMainDir, 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.warn('[configure-android] AndroidManifest.xml not found, skipping.');
  process.exit(0);
}

// 0. Load Capacitor appId & Firebase configuration upfront so package path, AndroidManifest.xml data paths & meta-data stay synced
const capacitorConfigPath = path.join(rootDir, 'capacitor.config.json');
let capacitorConfig = {};
if (fs.existsSync(capacitorConfigPath)) {
  try {
    capacitorConfig = JSON.parse(fs.readFileSync(capacitorConfigPath, 'utf8'));
  } catch (err) {
    console.warn('[configure-android] Could not parse capacitor.config.json:', err.message);
  }
}
const configuredPackageId =
  typeof capacitorConfig.appId === 'string' && capacitorConfig.appId.trim()
    ? capacitorConfig.appId.trim()
    : 'com.hemza.aichess';

const appletFirebaseConfigPath = path.join(rootDir, 'firebase-applet-config.json');
let appletFirebaseConfig = {};
if (fs.existsSync(appletFirebaseConfigPath)) {
  try {
    appletFirebaseConfig = JSON.parse(fs.readFileSync(appletFirebaseConfigPath, 'utf8'));
  } catch (err) {
    console.warn('[configure-android] Could not parse firebase-applet-config.json:', err.message);
  }
}

const configuredProjectId =
  typeof appletFirebaseConfig.projectId === 'string' && appletFirebaseConfig.projectId.trim()
    ? appletFirebaseConfig.projectId.trim()
    : 'sage-catbird-jg33w';
const configuredAuthDomain =
  typeof appletFirebaseConfig.authDomain === 'string' && appletFirebaseConfig.authDomain.trim()
    ? appletFirebaseConfig.authDomain.trim()
    : `${configuredProjectId}.firebaseapp.com`;
const configuredDatabaseId =
  typeof appletFirebaseConfig.firestoreDatabaseId === 'string'
    ? appletFirebaseConfig.firestoreDatabaseId.trim()
    : '';
const configuredAppId =
  typeof appletFirebaseConfig.appId === 'string' ? appletFirebaseConfig.appId.trim() : '';
const configuredApiKey =
  typeof appletFirebaseConfig.apiKey === 'string' ? appletFirebaseConfig.apiKey.trim() : '';
const configuredSenderId =
  typeof appletFirebaseConfig.messagingSenderId === 'string'
    ? appletFirebaseConfig.messagingSenderId.trim()
    : '';
const configuredStorageBucket =
  typeof appletFirebaseConfig.storageBucket === 'string'
    ? appletFirebaseConfig.storageBucket.trim()
    : '';
const configuredWebClientId =
  typeof appletFirebaseConfig.oAuthClientId === 'string'
    ? appletFirebaseConfig.oAuthClientId.trim()
    : '';

// 1. Ensure package attribute (if present) & audio permissions match in AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (/<manifest\b[^>]*\bpackage="([^"]+)"/.test(manifest)) {
  manifest = manifest.replace(
    /(<manifest\b[^>]*\bpackage=")([^"]+)(")/,
    (_, prefix, existingPkg, suffix) => {
      if (existingPkg !== configuredPackageId) {
        console.log(
          `[configure-android] Updated AndroidManifest.xml package from "${existingPkg}" to "${configuredPackageId}"`
        );
      }
      return `${prefix}${configuredPackageId}${suffix}`;
    }
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

const manifestAdditions = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
];

// Remove unused VIDEO_CAPTURE / CAMERA manifest entries if present from older builds
if (
  manifest.includes('android.permission.VIDEO_CAPTURE') ||
  manifest.includes('android.permission.CAMERA') ||
  manifest.includes('android.hardware.camera')
) {
  manifest = manifest
    .replace(/\s*<uses-permission android:name="android\.permission\.VIDEO_CAPTURE"\s*\/>/g, '')
    .replace(/\s*<uses-permission android:name="android\.permission\.CAMERA"\s*\/>/g, '')
    .replace(/\s*<uses-feature android:name="android\.hardware\.camera[^"]*"[^>]*\/>/g, '');
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

const missingLines = manifestAdditions.filter((line) => {
  const nameMatch = /android:name="([^"]+)"/.exec(line);
  return nameMatch ? !manifest.includes(nameMatch[1]) : false;
});

if (missingLines.length > 0) {
  manifest = manifest.replace(
    /<application\b/,
    `${missingLines.map((l) => `    ${l}`).join('\n')}\n\n    <application`
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[configure-android] Added permissions & features to AndroidManifest.xml');
}

// 1b. Ensure Android 11+ <queries> covers HTTPS browsers, Firebase Auth handler path, and app callback scheme
const queriesBlock = `    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="https" android:host="${configuredAuthDomain}" android:pathPrefix="/__/auth" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="https" android:host="${configuredProjectId}.web.app" android:pathPrefix="/__/auth" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="${configuredPackageId}" android:host="auth-complete" />
        </intent>
    </queries>`;

if (/<queries>[\s\S]*?<\/queries>/.test(manifest)) {
  manifest = manifest.replace(/<queries>[\s\S]*?<\/queries>/, queriesBlock.trim());
  fs.writeFileSync(manifestPath, manifest, 'utf8');
} else {
  manifest = manifest.replace(/<application\b/, `${queriesBlock}\n\n    <application`);
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[configure-android] Added Firebase & HTTPS browser <queries> to AndroidManifest.xml');
}

// 1b-2. Enforce Network Security Config (TLS only) & disable cleartext/unencrypted backup leaks
const xmlResDir = path.join(androidMainDir, 'res', 'xml');
fs.mkdirSync(xmlResDir, { recursive: true });
const networkSecurityPath = path.join(xmlResDir, 'network_security_config.xml');
const networkSecurityXml = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;
fs.writeFileSync(networkSecurityPath, networkSecurityXml, 'utf8');

const ensureAppAttribute = (src, attrName, attrVal) => {
  const regex = new RegExp(`(<application\\b[^>]*\\b${attrName}=["'])([^"']*)(["'])`);
  if (regex.test(src)) {
    return src.replace(regex, `$1${attrVal}$3`);
  }
  return src.replace(/<application\b/, `<application\n        ${attrName}="${attrVal}"`);
};

manifest = ensureAppAttribute(manifest, 'android:networkSecurityConfig', '@xml/network_security_config');
manifest = ensureAppAttribute(manifest, 'android:usesCleartextTraffic', 'false');
manifest = ensureAppAttribute(manifest, 'android:allowBackup', 'false');
fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('[configure-android] Applied network_security_config.xml, usesCleartextTraffic=false, allowBackup=false');

// 1c. Ensure deep-link return intent-filter for com.hemza.aichess://auth-complete, android:exported="true", and singleTask launchMode
if (!manifest.includes('android:launchMode=')) {
  manifest = manifest.replace(
    /(<activity[^>]*android:name="[^"]*MainActivity")/,
    '$1 android:launchMode="singleTask"'
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

if (!/<activity[^>]*android:name="[^"]*MainActivity"[^>]*android:exported=/.test(manifest)) {
  manifest = manifest.replace(
    /(<activity[^>]*android:name="[^"]*MainActivity")/,
    '$1 android:exported="true"'
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

const mainActivityBlockMatch = manifest.match(/<activity[^>]*android:name="[^"]*MainActivity"[\s\S]*?<\/activity>/);
if (!mainActivityBlockMatch || !mainActivityBlockMatch[0].includes(`android:scheme="${configuredPackageId}"`)) {
  const authIntentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${configuredPackageId}" android:host="auth-complete" />
            </intent-filter>`;
  const selfClosingMainActivity = /(<activity[^>]*android:name="[^"]*MainActivity"[^>]*)\/>/;
  if (selfClosingMainActivity.test(manifest)) {
    manifest = manifest.replace(selfClosingMainActivity, `$1>${authIntentFilter}\n        </activity>`);
  } else {
    manifest = manifest.replace(
      /(<activity[^>]*android:name="[^"]*MainActivity"[^>]*>)/,
      `$1${authIntentFilter}`
    );
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`[configure-android] Added ${configuredPackageId}://auth-complete intent-filter to AndroidManifest.xml`);
}

// 2. Patch MainActivity.java or MainActivity.kt to bridge WebView PermissionRequest (audio) + external Google OAuth browser routing
const javaBaseDir = path.join(androidMainDir, 'java');
function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java' || entry.name === 'MainActivity.kt') {
      return full;
    }
  }
  return null;
}

const mainActivityPath = findMainActivity(javaBaseDir);
const expectedMainActivityRelDir = path.join('java', ...configuredPackageId.split('.'));
if (mainActivityPath) {
  const mainActivityRel = path.relative(androidMainDir, mainActivityPath).replace(/\\/g, '/');
  if (!mainActivityRel.startsWith(expectedMainActivityRelDir.replace(/\\/g, '/') + '/')) {
    console.warn(
      `[configure-android] Notice: MainActivity path (${mainActivityRel}) differs from expected package directory (${expectedMainActivityRelDir}).`
    );
  }
}
if (mainActivityPath && mainActivityPath.endsWith('.java')) {
  let javaSrc = fs.readFileSync(mainActivityPath, 'utf8');
  if (!javaSrc.includes('BridgeWebChromeClient')) {
    const importsBlock = [
      'import android.Manifest;',
      'import android.content.Intent;',
      'import android.content.pm.PackageManager;',
      'import android.net.Uri;',
      'import android.os.Bundle;',
      'import android.webkit.PermissionRequest;',
      'import android.webkit.WebResourceRequest;',
      'import android.webkit.WebSettings;',
      'import android.webkit.WebView;',
      'import androidx.annotation.NonNull;',
      'import androidx.core.app.ActivityCompat;',
      'import androidx.core.content.ContextCompat;',
      'import com.getcapacitor.BridgeWebChromeClient;',
      'import com.getcapacitor.BridgeWebViewClient;',
      'import java.util.ArrayList;',
      'import java.util.List;',
    ].join('\n');

    javaSrc = javaSrc.replace(
      'import com.getcapacitor.BridgeActivity;',
      `import com.getcapacitor.BridgeActivity;\n${importsBlock}`
    );

    const onCreateBody = `
    private static final int WEB_MEDIA_PERMISSION_REQUEST_CODE = 1001;
    private PermissionRequest pendingWebPermissionRequest;

    private boolean openExternalAuthIfNeeded(Uri uri) {
        if (uri == null) return false;
        String urlStr = uri.toString();
        if (urlStr.contains("/mobile-auth")
                || urlStr.contains("mobileAuthSession=")
                || urlStr.contains("__/auth/")) {
            try {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, uri);
                browserIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(browserIntent);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
        return false;
    }

    private void forwardAuthCallbackIntent(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        if (data != null && "auth-complete".equals(data.getHost()) && this.bridge != null && this.bridge.getWebView() != null) {
            final String quotedUrl = org.json.JSONObject.quote(data.toString());
            final String js = "window.__PENDING_MOBILE_AUTH_URL__ = " + quotedUrl + ";"
                    + "window.dispatchEvent(new CustomEvent('mobile-auth-complete', { detail: { url: " + quotedUrl + " } }));";
            this.bridge.getWebView().post(() ->
                this.bridge.getWebView().evaluateJavascript(js, null)
            );
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        forwardAuthCallbackIntent(intent);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings webSettings = this.bridge.getWebView().getSettings();
            webSettings.setSupportMultipleWindows(false);
            webSettings.setDomStorageEnabled(true);
            webSettings.setMediaPlaybackRequiresUserGesture(false);
            webSettings.setCacheMode(WebSettings.LOAD_DEFAULT);
            this.bridge.getWebView().setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request != null && openExternalAuthIfNeeded(request.getUrl())) {
                        return true;
                    }
                    return super.shouldOverrideUrlLoading(view, request);
                }
            });
            this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    if (request == null || request.getResources() == null) return;
                    runOnUiThread(() -> {
                        List<String> neededOsPermissions = new ArrayList<>();
                        for (String res : request.getResources()) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                                    && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                neededOsPermissions.add(Manifest.permission.RECORD_AUDIO);
                            }
                        }

                        if (neededOsPermissions.isEmpty()) {
                            request.grant(request.getResources());
                        } else {
                            pendingWebPermissionRequest = request;
                            ActivityCompat.requestPermissions(
                                MainActivity.this,
                                neededOsPermissions.toArray(new String[0]),
                                WEB_MEDIA_PERMISSION_REQUEST_CODE
                            );
                        }
                    });
                }

                @Override
                public void onPermissionRequestCanceled(PermissionRequest request) {
                    super.onPermissionRequestCanceled(request);
                    if (pendingWebPermissionRequest == request) {
                        pendingWebPermissionRequest = null;
                    }
                }
            });
            forwardAuthCallbackIntent(getIntent());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == WEB_MEDIA_PERMISSION_REQUEST_CODE && pendingWebPermissionRequest != null) {
            final PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;
            boolean allGranted = grantResults.length > 0;
            for (int result : grantResults) {
                if (result != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
            final boolean granted = allGranted;
            runOnUiThread(() -> {
                if (granted) {
                    req.grant(req.getResources());
                } else {
                    req.deny();
                }
            });
        }
    }
`;
    javaSrc = javaSrc.replace(
      /public class MainActivity extends BridgeActivity\s*\{/,
      `public class MainActivity extends BridgeActivity {\n${onCreateBody}`
    );
    fs.writeFileSync(mainActivityPath, javaSrc, 'utf8');
    console.log(`[configure-android] Patched ${mainActivityPath} with BridgeWebChromeClient, OAuth routing & audio permission`);
  }
} else if (mainActivityPath && mainActivityPath.endsWith('.kt')) {
  let ktSrc = fs.readFileSync(mainActivityPath, 'utf8');
  if (!ktSrc.includes('BridgeWebChromeClient')) {
    const importsBlock = [
      'import android.Manifest',
      'import android.content.Intent',
      'import android.content.pm.PackageManager',
      'import android.net.Uri',
      'import android.os.Bundle',
      'import android.webkit.PermissionRequest',
      'import android.webkit.WebResourceRequest',
      'import android.webkit.WebSettings',
      'import android.webkit.WebView',
      'import androidx.core.app.ActivityCompat',
      'import androidx.core.content.ContextCompat',
      'import com.getcapacitor.BridgeWebChromeClient',
      'import com.getcapacitor.BridgeWebViewClient',
    ].join('\n');

    ktSrc = ktSrc.replace(
      'import com.getcapacitor.BridgeActivity',
      `import com.getcapacitor.BridgeActivity\n${importsBlock}`
    );

    const onCreateBody = `
    private val webMediaPermissionRequestCode = 1001
    private var pendingWebPermissionRequest: PermissionRequest? = null

    private fun openExternalAuthIfNeeded(uri: Uri?): Boolean {
        val urlStr = uri?.toString() ?: return false
        if (urlStr.contains("/mobile-auth")
            || urlStr.contains("mobileAuthSession=")
            || urlStr.contains("__/auth/")) {
            return try {
                val browserIntent = Intent(Intent.ACTION_VIEW, uri)
                browserIntent.addCategory(Intent.CATEGORY_BROWSABLE)
                startActivity(browserIntent)
                true
            } catch (_: Exception) {
                false
            }
        }
        return false
    }

    private fun forwardAuthCallbackIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.host == "auth-complete") {
            val quotedUrl = org.json.JSONObject.quote(data.toString())
            val js = "window.__PENDING_MOBILE_AUTH_URL__ = $quotedUrl;window.dispatchEvent(new CustomEvent('mobile-auth-complete', { detail: { url: $quotedUrl } }));"
            bridge?.webView?.post {
                bridge?.webView?.evaluateJavascript(js, null)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        forwardAuthCallbackIntent(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        bridge?.webView?.settings?.apply {
            setSupportMultipleWindows(false)
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        bridge?.webView?.webViewClient = object : BridgeWebViewClient(bridge) {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                if (openExternalAuthIfNeeded(request?.url)) {
                    return true
                }
                return super.shouldOverrideUrlLoading(view, request)
            }
        }
        bridge?.webView?.webChromeClient = object : BridgeWebChromeClient(bridge) {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val needed = mutableListOf<String>()
                    for (res in request.resources) {
                        if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                            ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                        ) {
                            needed.add(Manifest.permission.RECORD_AUDIO)
                        }
                    }
                    if (needed.isEmpty()) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermissionRequest = request
                        ActivityCompat.requestPermissions(this@MainActivity, needed.toTypedArray(), webMediaPermissionRequestCode)
                    }
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                super.onPermissionRequestCanceled(request)
                if (pendingWebPermissionRequest == request) {
                    pendingWebPermissionRequest = null
                }
            }
        }
        forwardAuthCallbackIntent(intent)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == webMediaPermissionRequestCode) {
            val req = pendingWebPermissionRequest ?: return
            pendingWebPermissionRequest = null
            val allGranted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
            runOnUiThread {
                if (allGranted) req.grant(req.resources) else req.deny()
            }
        }
    }
`;
    ktSrc = ktSrc.replace(
      /class MainActivity\s*:\s*BridgeActivity\(\)\s*\{/,
      `class MainActivity : BridgeActivity() {\n${onCreateBody}`
    );
    fs.writeFileSync(mainActivityPath, ktSrc, 'utf8');
    console.log(`[configure-android] Patched ${mainActivityPath} with BridgeWebChromeClient, OAuth routing & audio permission`);
  }
}

// 3. Replace Android Adaptive Icons (API 26+) & legacy mipmap launcher icons
const resDir = path.join(androidMainDir, 'res');
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');
const maskable512 = path.join(rootDir, 'public', 'pwa-maskable-512x512.png');

if (fs.existsSync(resDir) && fs.existsSync(icon512) && fs.existsSync(icon192)) {
  // Remove Capacitor's default vector/XML foreground/background drawables so mipmap PNGs take precedence
  for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('drawable')) {
      const drawableDir = path.join(resDir, entry.name);
      for (const file of fs.readdirSync(drawableDir)) {
        if (
          file.startsWith('ic_launcher_foreground') ||
          file.startsWith('ic_launcher_background')
        ) {
          fs.rmSync(path.join(drawableDir, file), { force: true });
        }
      }
    }
  }

  // Write mipmap icons across all density buckets
  const densities = [
    { dir: 'mipmap-mdpi', legacy: icon192 },
    { dir: 'mipmap-hdpi', legacy: icon192 },
    { dir: 'mipmap-xhdpi', legacy: icon192 },
    { dir: 'mipmap-xxhdpi', legacy: icon512 },
    { dir: 'mipmap-xxxhdpi', legacy: icon512 },
  ];

  const fgSource = fs.existsSync(maskable512) ? maskable512 : icon512;

  for (const { dir, legacy } of densities) {
    const targetDir = path.join(resDir, dir);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(legacy, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(legacy, path.join(targetDir, 'ic_launcher_round.png'));
    fs.copyFileSync(fgSource, path.join(targetDir, 'ic_launcher_foreground.png'));
    // Remove any stale ic_launcher_background.png (e.g. 1-bit PNG) so @color/ic_launcher_background is cleanly used
    fs.rmSync(path.join(targetDir, 'ic_launcher_background.png'), { force: true });
  }

  // Ensure API 26+ adaptive icon XMLs use solid color background + crisp foreground mipmap
  const anyDpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  fs.mkdirSync(anyDpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  // Ensure values/ic_launcher_background.xml exists cleanly
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const valuesBgXml = path.join(valuesDir, 'ic_launcher_background.xml');
  fs.writeFileSync(
    valuesBgXml,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B0E14</color>\n</resources>\n`,
    'utf8'
  );

  console.log('[configure-android] Replaced Android adaptive & legacy launcher icons');
}

// 4. Sync Android versionName & versionCode from package.json so APK upgrades cleanly
const pkgPath = path.join(rootDir, 'package.json');
const gradleGroovyPath = path.join(rootDir, 'android', 'app', 'build.gradle');
const gradleKtsPath = path.join(rootDir, 'android', 'app', 'build.gradle.kts');
const targetGradlePath = fs.existsSync(gradleGroovyPath)
  ? gradleGroovyPath
  : fs.existsSync(gradleKtsPath)
  ? gradleKtsPath
  : null;

if (fs.existsSync(pkgPath) && targetGradlePath) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const rawVersion = typeof pkg.version === 'string' ? pkg.version.trim() : '';
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(rawVersion);
  if (match) {
    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = Number(match[3]);
    const versionCode = major * 10000 + minor * 100 + patch;
    let gradleSrc = fs.readFileSync(targetGradlePath, 'utf8');
    gradleSrc = gradleSrc
      .replace(/\bnamespace\s*=?\s*["'][^"']+["']/, (m) =>
        m.includes('=') ? `namespace = "${configuredPackageId}"` : `namespace "${configuredPackageId}"`
      )
      .replace(/\bapplicationId\s*=?\s*["'][^"']+["']/, (m) =>
        m.includes('=') ? `applicationId = "${configuredPackageId}"` : `applicationId "${configuredPackageId}"`
      )
      .replace(/\bversionCode\s*=?\s*\d+/, (m) =>
        m.includes('=') ? `versionCode = ${versionCode}` : `versionCode ${versionCode}`
      )
      .replace(/\bversionName\s*=?\s*["'][^"']+["']/, (m) =>
        m.includes('=') ? `versionName = "${rawVersion}"` : `versionName "${rawVersion}"`
      );
    if (!gradleSrc.includes('noCompress')) {
      const noCompressBlock = targetGradlePath.endsWith('.kts')
        ? `android {\n    androidResources {\n        noCompress += "wasm"\n    }`
        : `android {\n    androidResources {\n        noCompress 'wasm'\n    }`;
      gradleSrc = gradleSrc.replace(/android\s*\{/, noCompressBlock);
    }

    // Helper to patch debug & release inside buildTypes { ... } safely regardless of declaration order
    const findMatchingBrace = (src, openBraceIndex) => {
      let depth = 0;
      let inSingle = false;
      let inDouble = false;
      let inLineComment = false;
      let inBlockComment = false;
      for (let i = openBraceIndex; i < src.length; i++) {
        const ch = src[i];
        const next = src[i + 1] || '';
        if (inLineComment) {
          if (ch === '\n') inLineComment = false;
          continue;
        }
        if (inBlockComment) {
          if (ch === '*' && next === '/') {
            inBlockComment = false;
            i++;
          }
          continue;
        }
        if (inSingle) {
          if (ch === '\\') { i++; continue; }
          if (ch === "'") inSingle = false;
          continue;
        }
        if (inDouble) {
          if (ch === '\\') { i++; continue; }
          if (ch === '"') inDouble = false;
          continue;
        }
        if (ch === '/' && next === '/') { inLineComment = true; i++; continue; }
        if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
        if (ch === "'") { inSingle = true; continue; }
        if (ch === '"') { inDouble = true; continue; }
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) return i;
        }
      }
      return -1;
    };

    const patchBuildTypesSigning = (src, isKts) => {
      const btMatch = /\bbuildTypes\s*\{/.exec(src);
      if (!btMatch) return src;
      const openIdx = btMatch.index + btMatch[0].length - 1;
      const closeIdx = findMatchingBrace(src, openIdx);
      if (closeIdx === -1) return src;

      let btBody = src.slice(openIdx + 1, closeIdx);
      if (isKts) {
        const ktsDebugAssign = `if (signingConfigs.findByName("debug")?.storeFile != null) { signingConfig = signingConfigs.getByName("debug") }`;
        const ktsReleaseAssign = `val releaseCfg = signingConfigs.getByName("release")\n            if (releaseCfg.storeFile != null) { signingConfig = releaseCfg }`;
        if (!btBody.includes('signingConfigs.getByName("debug")')) {
          if (/(?:getByName\("debug"\)|named\("debug"\)|\bdebug)\s*\{/.test(btBody)) {
            btBody = btBody.replace(
              /((?:getByName\("debug"\)|named\("debug"\)|\bdebug)\s*\{)/,
              `$1\n            ${ktsDebugAssign}`
            );
          } else {
            btBody = `\n        getByName("debug") {\n            ${ktsDebugAssign}\n        }` + btBody;
          }
        }
        if (!btBody.includes('signingConfigs.getByName("release")')) {
          btBody = btBody.replace(
            /((?:getByName\("release"\)|named\("release"\)|\brelease)\s*\{)/,
            `$1\n            ${ktsReleaseAssign}`
          );
        }
      } else {
        const groovyDebugAssign = `if (signingConfigs.findByName('debug')?.storeFile != null) {\n                signingConfig signingConfigs.debug\n            }`;
        const groovyReleaseAssign = `if (signingConfigs.release.storeFile != null) {\n                signingConfig signingConfigs.release\n            }`;
        if (!btBody.includes('signingConfigs.debug')) {
          if (/\bdebug\s*\{/.test(btBody)) {
            btBody = btBody.replace(/(\bdebug\s*\{)/, `$1\n            ${groovyDebugAssign}`);
          } else {
            btBody = `\n        debug {\n            ${groovyDebugAssign}\n        }` + btBody;
          }
        }
        if (!btBody.includes('signingConfigs.release')) {
          btBody = btBody.replace(/(\brelease\s*\{)/, `$1\n            ${groovyReleaseAssign}`);
        }
      }

      return src.slice(0, openIdx + 1) + btBody + src.slice(closeIdx);
    };

    // Inject universal v1/v2/v3/v4 APK & AAB digital signing configuration (debug.keystore + release keystore.properties/env)
    if (!gradleSrc.includes('CVSU_SIGNING_CONFIGURED')) {
      if (targetGradlePath.endsWith('.kts')) {
        gradleSrc = patchBuildTypesSigning(gradleSrc, true);
        const ktsSigningHeader = `import java.util.Properties\nimport java.io.FileInputStream\n\n// CVSU_SIGNING_CONFIGURED\nval cvsuKeystoreProps = Properties()\nval cvsuKeystorePropsFile = rootProject.file("keystore.properties")\nif (cvsuKeystorePropsFile.exists()) {\n    cvsuKeystoreProps.load(FileInputStream(cvsuKeystorePropsFile))\n}\n`;
        gradleSrc = ktsSigningHeader + gradleSrc;
        const ktsSigningBlock = `android {\n    signingConfigs {\n        getByName("debug") {\n            val projectDebugKs = rootProject.file("../debug.keystore")\n            if (projectDebugKs.exists()) {\n                storeFile = projectDebugKs\n                storePassword = "android"\n                keyAlias = "androiddebugkey"\n                keyPassword = "android"\n            }\n            enableV1Signing = true\n            enableV2Signing = true\n            enableV3Signing = true\n            enableV4Signing = true\n        }\n        create("release") {\n            val ksPath = cvsuKeystoreProps.getProperty("storeFile") ?: System.getenv("ANDROID_KEYSTORE_PATH")\n            if (!ksPath.isNullOrBlank()) {\n                storeFile = file(ksPath)\n                storePassword = cvsuKeystoreProps.getProperty("storePassword") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ""\n                keyAlias = cvsuKeystoreProps.getProperty("keyAlias") ?: System.getenv("ANDROID_KEY_ALIAS") ?: ""\n                keyPassword = cvsuKeystoreProps.getProperty("keyPassword") ?: System.getenv("ANDROID_KEY_PASSWORD") ?: ""\n            }\n            enableV1Signing = true\n            enableV2Signing = true\n            enableV3Signing = true\n            enableV4Signing = true\n        }\n    }`;
        gradleSrc = gradleSrc.replace(/android\s*\{/, ktsSigningBlock);
      } else {
        gradleSrc = patchBuildTypesSigning(gradleSrc, false);
        const groovySigningHeader = `// CVSU_SIGNING_CONFIGURED\ndef cvsuKeystoreProps = new Properties()\ndef cvsuKeystorePropsFile = rootProject.file('keystore.properties')\nif (cvsuKeystorePropsFile.exists()) {\n    cvsuKeystoreProps.load(new FileInputStream(cvsuKeystorePropsFile))\n}\n`;
        gradleSrc = groovySigningHeader + gradleSrc;
        const groovySigningBlock = `android {\n    signingConfigs {\n        debug {\n            def projectDebugKs = rootProject.file('../debug.keystore')\n            if (projectDebugKs.exists()) {\n                storeFile projectDebugKs\n                storePassword 'android'\n                keyAlias 'androiddebugkey'\n                keyPassword 'android'\n            }\n            enableV1Signing = true\n            enableV2Signing = true\n            enableV3Signing = true\n            enableV4Signing = true\n        }\n        release {\n            def ksPath = cvsuKeystoreProps['storeFile'] ?: System.getenv('ANDROID_KEYSTORE_PATH')\n            if (ksPath) {\n                storeFile file(ksPath)\n                storePassword(cvsuKeystoreProps['storePassword'] ?: System.getenv('ANDROID_KEYSTORE_PASSWORD') ?: '')\n                keyAlias(cvsuKeystoreProps['keyAlias'] ?: System.getenv('ANDROID_KEY_ALIAS') ?: '')\n                keyPassword(cvsuKeystoreProps['keyPassword'] ?: System.getenv('ANDROID_KEY_PASSWORD') ?: '')\n            }\n            enableV1Signing = true\n            enableV2Signing = true\n            enableV3Signing = true\n            enableV4Signing = true\n        }\n    }`;
        gradleSrc = gradleSrc.replace(/android\s*\{/, groovySigningBlock);
      }
    }

    // Write android/keystore.properties cleanly at build time only when env vars are set
    const envKsPath = (process.env.ANDROID_KEYSTORE_PATH || '').trim();
    const envKsPass = (process.env.ANDROID_KEYSTORE_PASSWORD || '').trim();
    const envKeyAlias = (process.env.ANDROID_KEY_ALIAS || '').trim();
    const envKeyPass = (process.env.ANDROID_KEY_PASSWORD || '').trim();
    if (envKsPath && envKsPass && envKeyAlias) {
      const ksPropsDest = path.join(rootDir, 'android', 'keystore.properties');
      const resolvedKsPath = path.isAbsolute(envKsPath) ? envKsPath : path.resolve(rootDir, envKsPath);
      const propsContent = [
        `storeFile=${resolvedKsPath.replace(/\\/g, '/')}`,
        `storePassword=${envKsPass}`,
        `keyAlias=${envKeyAlias}`,
        `keyPassword=${envKeyPass || envKsPass}`,
      ].join('\n');
      fs.writeFileSync(ksPropsDest, propsContent + '\n', { encoding: 'utf8', mode: 0o600 });
      console.log('[configure-android] Provisioned android/keystore.properties from build environment variables');
    }

    fs.writeFileSync(targetGradlePath, gradleSrc, 'utf8');
    console.log(
      `[configure-android] Synced ${path.basename(targetGradlePath)} (appId="${configuredPackageId}", versionName="${rawVersion}", versionCode=${versionCode}, v1-v4 signing enabled)`
    );
  }
}

// 4a-1. Configure Google Services plugin in project-level build.gradle / build.gradle.kts
const rootGradleGroovyPath = path.join(rootDir, 'android', 'build.gradle');
const rootGradleKtsPath = path.join(rootDir, 'android', 'build.gradle.kts');
const targetRootGradlePath = fs.existsSync(rootGradleGroovyPath)
  ? rootGradleGroovyPath
  : fs.existsSync(rootGradleKtsPath)
  ? rootGradleKtsPath
  : null;

if (targetRootGradlePath) {
  let rootGradleSrc = fs.readFileSync(targetRootGradlePath, 'utf8');
  const isRootKts = targetRootGradlePath.endsWith('.kts');
  const googleServicesVersion = '4.4.2';

  if (
    !rootGradleSrc.includes('com.google.gms:google-services') &&
    !rootGradleSrc.includes('com.google.gms.google-services')
  ) {
    if (/(buildscript\s*\{[\s\S]*?dependencies\s*\{)/.test(rootGradleSrc)) {
      const classpathLine = isRootKts
        ? `classpath("com.google.gms:google-services:${googleServicesVersion}")`
        : `classpath 'com.google.gms:google-services:${googleServicesVersion}'`;
      rootGradleSrc = rootGradleSrc.replace(
        /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/,
        `$1\n        ${classpathLine}`
      );
    } else if (/plugins\s*\{/.test(rootGradleSrc)) {
      const pluginLine = isRootKts
        ? `id("com.google.gms.google-services") version "${googleServicesVersion}" apply false`
        : `id 'com.google.gms.google-services' version '${googleServicesVersion}' apply false`;
      rootGradleSrc = rootGradleSrc.replace(
        /(plugins\s*\{)/,
        `$1\n    ${pluginLine}`
      );
    } else {
      const buildscriptBlock = isRootKts
        ? `buildscript {\n    repositories {\n        google()\n        mavenCentral()\n    }\n    dependencies {\n        classpath("com.google.gms:google-services:${googleServicesVersion}")\n    }\n}\n\n`
        : `buildscript {\n    repositories {\n        google()\n        mavenCentral()\n    }\n    dependencies {\n        classpath 'com.google.gms:google-services:${googleServicesVersion}'\n    }\n}\n\n`;
      rootGradleSrc = buildscriptBlock + rootGradleSrc;
    }

    fs.writeFileSync(targetRootGradlePath, rootGradleSrc, 'utf8');
    console.log(
      `[configure-android] Added Google Services Gradle plugin (${googleServicesVersion}) to project-level ${path.basename(targetRootGradlePath)}`
    );
  }
}

// 4a-2. Apply Google Services plugin & Firebase BoM libraries in app-level build.gradle / build.gradle.kts
if (targetGradlePath) {
  let appGradleSrc = fs.readFileSync(targetGradlePath, 'utf8');
  const isAppKts = targetGradlePath.endsWith('.kts');
  const firebaseBomVersion = '33.10.0';
  let appGradleModified = false;

  if (!appGradleSrc.includes('com.google.firebase:firebase-bom')) {
    const firebaseDepsBlock = isAppKts
      ? [
          `    // Firebase BoM & SDKs`,
          `    implementation(platform("com.google.firebase:firebase-bom:${firebaseBomVersion}"))`,
          `    implementation("com.google.firebase:firebase-analytics")`,
          `    implementation("com.google.firebase:firebase-auth")`,
          `    implementation("com.google.firebase:firebase-firestore")`,
        ].join('\n')
      : [
          `    // Firebase BoM & SDKs`,
          `    implementation platform('com.google.firebase:firebase-bom:${firebaseBomVersion}')`,
          `    implementation 'com.google.firebase:firebase-analytics'`,
          `    implementation 'com.google.firebase:firebase-auth'`,
          `    implementation 'com.google.firebase:firebase-firestore'`,
        ].join('\n');

    if (/\bdependencies\s*\{/.test(appGradleSrc)) {
      appGradleSrc = appGradleSrc.replace(
        /(\bdependencies\s*\{)/,
        `$1\n${firebaseDepsBlock}`
      );
    } else {
      appGradleSrc += `\n\ndependencies {\n${firebaseDepsBlock}\n}\n`;
    }
    appGradleModified = true;
  }

  if (!appGradleSrc.includes('com.google.gms.google-services')) {
    const applyGoogleServicesBlock = isAppKts
      ? `\nif (file("google-services.json").exists()) {\n    apply(plugin = "com.google.gms.google-services")\n}\n`
      : `\nif (file('google-services.json').exists() && file('google-services.json').text.trim()) {\n    apply plugin: 'com.google.gms.google-services'\n}\n`;
    appGradleSrc += applyGoogleServicesBlock;
    appGradleModified = true;
  }

  if (appGradleModified) {
    fs.writeFileSync(targetGradlePath, appGradleSrc, 'utf8');
    console.log(
      `[configure-android] Applied Google Services plugin & Firebase BoM (${firebaseBomVersion}) libraries in app-level ${path.basename(targetGradlePath)}`
    );
  }
}

// 4b. Prune unused debug screenshots from bundled Capacitor assets to keep APK fast & lean
const bundledAistudioDir = path.join(androidMainDir, 'assets', 'public', 'assets', 'aistudio');
if (fs.existsSync(bundledAistudioDir)) {
  const keepFiles = new Set([
    '1795736425245_8118926f.jpg',
    'FB_IMG_1795486450572_eb120a57.jpg',
    'apple-touch-icon_f4ce301f.png',
  ]);
  let pruned = 0;
  for (const file of fs.readdirSync(bundledAistudioDir)) {
    if (!keepFiles.has(file)) {
      fs.rmSync(path.join(bundledAistudioDir, file), { force: true });
      pruned++;
    }
  }
  if (pruned > 0) {
    console.log(`[configure-android] Pruned ${pruned} unused screenshot assets from Android APK bundle`);
  }
}

// 5. Sync google-services.json (if provided at root or via GOOGLE_SERVICES_JSON env), strings.xml & AndroidManifest.xml <meta-data>
const androidAppDir = path.join(rootDir, 'android', 'app');
const targetGoogleServicesPath = path.join(androidAppDir, 'google-services.json');
const rootGoogleServicesPath = path.join(rootDir, 'google-services.json');

let resolvedWebClientId = configuredWebClientId;
let resolvedProjectId = configuredProjectId;
let resolvedAuthDomain = configuredAuthDomain;
let resolvedDatabaseId = configuredDatabaseId;
let resolvedAppId = configuredAppId;
let resolvedApiKey = configuredApiKey;
let resolvedSenderId = configuredSenderId;
let resolvedStorageBucket = configuredStorageBucket;

const envGoogleServices = (process.env.GOOGLE_SERVICES_JSON || '').trim();
let wroteFromEnvGs = false;
if (envGoogleServices) {
  try {
    const rawJsonText = envGoogleServices.startsWith('{')
      ? envGoogleServices
      : Buffer.from(envGoogleServices, 'base64').toString('utf8');
    const parsedEnvGs = JSON.parse(rawJsonText);
    if (parsedEnvGs && parsedEnvGs.project_info && Array.isArray(parsedEnvGs.client)) {
      fs.writeFileSync(targetGoogleServicesPath, JSON.stringify(parsedEnvGs, null, 2), 'utf8');
      wroteFromEnvGs = true;
      console.log('[configure-android] Wrote android/app/google-services.json from GOOGLE_SERVICES_JSON');
    }
  } catch (err) {
    console.warn('[configure-android] GOOGLE_SERVICES_JSON is not valid JSON/base64 JSON:', err.message);
  }
}
if (!wroteFromEnvGs && fs.existsSync(rootGoogleServicesPath)) {
  fs.copyFileSync(rootGoogleServicesPath, targetGoogleServicesPath);
  console.log('[configure-android] Copied root google-services.json to android/app/google-services.json');
}

let hasValidGoogleServicesJson = false;
if (fs.existsSync(targetGoogleServicesPath)) {
  try {
    const gs = JSON.parse(fs.readFileSync(targetGoogleServicesPath, 'utf8'));
    const gsProjectId = gs?.project_info?.project_id || '';
    if (resolvedProjectId && gsProjectId && gsProjectId !== resolvedProjectId) {
      console.warn(
        `[configure-android] Warning: google-services.json project_id (${gsProjectId}) differs from firebase-applet-config.json (${resolvedProjectId})`
      );
    }
    if (gsProjectId) {
      resolvedProjectId = gsProjectId;
      if (!resolvedAuthDomain) {
        resolvedAuthDomain = `${gsProjectId}.firebaseapp.com`;
      }
    }
    if (gs?.project_info?.project_number) resolvedSenderId = String(gs.project_info.project_number);
    if (gs?.project_info?.storage_bucket) resolvedStorageBucket = String(gs.project_info.storage_bucket);

    const exactPackageClient = gs?.client?.find(
      (c) => c?.client_info?.android_client_info?.package_name === configuredPackageId
    );
    if (!exactPackageClient) {
      console.warn(
        `[configure-android] Warning: google-services.json has no Android client matching package "${configuredPackageId}".`
      );
    }
    const matchingClient = exactPackageClient || gs?.client?.[0];
    if (matchingClient?.client_info?.mobilesdk_app_id) {
      resolvedAppId = String(matchingClient.client_info.mobilesdk_app_id).trim();
    }
    if (matchingClient?.api_key?.[0]?.current_key) {
      resolvedApiKey = String(matchingClient.api_key[0].current_key).trim();
    }
    const webOauth = matchingClient?.oauth_client?.find((o) => o?.client_type === 3 && typeof o?.client_id === 'string');
    if (webOauth?.client_id) {
      resolvedWebClientId = webOauth.client_id.trim();
    }
    hasValidGoogleServicesJson = Boolean(gs?.project_info && Array.isArray(gs?.client) && gs.client.length > 0);
  } catch (err) {
    console.warn('[configure-android] Failed reading android/app/google-services.json:', err.message);
  }
}

const stringsXmlPath = path.join(resDir, 'values', 'strings.xml');
let stringsXmlReady = false;
if (fs.existsSync(stringsXmlPath)) {
  let stringsXml = fs.readFileSync(stringsXmlPath, 'utf8');
  const upsertStringResource = (xml, name, value) => {
    if (!value) return xml;
    const escapedVal = String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const regex = new RegExp(`<string\\s+name="${name}"[^>]*>[\\s\\S]*?<\\/string>`);
    const tag = `<string name="${name}" translatable="false">${escapedVal}</string>`;
    if (regex.test(xml)) {
      return xml.replace(regex, tag);
    }
    return xml.replace('</resources>', `    ${tag}\n</resources>`);
  };
  const removeStringResource = (xml, name) =>
    xml.replace(new RegExp(`\\s*<string\\s+name="${name}"[^>]*>[\\s\\S]*?<\\/string>`, 'g'), '');

  stringsXml = upsertStringResource(stringsXml, 'firebase_project_id', resolvedProjectId);
  stringsXml = upsertStringResource(stringsXml, 'firebase_database_id', resolvedDatabaseId);
  stringsXml = upsertStringResource(stringsXml, 'firebase_auth_domain', resolvedAuthDomain);

  // Avoid duplicate resource merge errors when com.google.gms.google-services generates these from google-services.json
  if (hasValidGoogleServicesJson) {
    for (const pluginManagedKey of [
      'default_web_client_id',
      'google_app_id',
      'google_api_key',
      'gcm_defaultSenderId',
      'google_storage_bucket',
    ]) {
      stringsXml = removeStringResource(stringsXml, pluginManagedKey);
    }
  } else {
    stringsXml = upsertStringResource(stringsXml, 'default_web_client_id', resolvedWebClientId);
    stringsXml = upsertStringResource(stringsXml, 'google_app_id', resolvedAppId);
    stringsXml = upsertStringResource(stringsXml, 'google_api_key', resolvedApiKey);
    stringsXml = upsertStringResource(stringsXml, 'gcm_defaultSenderId', resolvedSenderId);
    stringsXml = upsertStringResource(stringsXml, 'google_storage_bucket', resolvedStorageBucket);
  }
  fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
  stringsXmlReady = true;
  console.log('[configure-android] Synced Firebase string resources to strings.xml');
}

// 5b. Inject/sync Firebase <meta-data> tags inside <application> in AndroidManifest.xml
manifest = fs.readFileSync(manifestPath, 'utf8');
const upsertManifestMetaData = (xml, metaName, metaValue) => {
  if (!metaValue) return xml;
  const escapedVal = String(metaValue)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const escapedName = metaName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingMetaRegex = new RegExp(
    `<meta-data\\b[^>]*android:name="${escapedName}"[^>]*?\\/>`,
    'g'
  );
  const tag = `<meta-data android:name="${metaName}" android:value="${escapedVal}" />`;
  if (existingMetaRegex.test(xml)) {
    return xml.replace(existingMetaRegex, tag);
  }
  return xml.replace('</application>', `        ${tag}\n    </application>`);
};

if (stringsXmlReady) {
  manifest = upsertManifestMetaData(manifest, `${configuredPackageId}.firebase_project_id`, '@string/firebase_project_id');
  if (resolvedDatabaseId) {
    manifest = upsertManifestMetaData(manifest, `${configuredPackageId}.firebase_database_id`, '@string/firebase_database_id');
  }
  if (resolvedAuthDomain) {
    manifest = upsertManifestMetaData(manifest, `${configuredPackageId}.firebase_auth_domain`, '@string/firebase_auth_domain');
  }
} else {
  manifest = upsertManifestMetaData(manifest, `${configuredPackageId}.firebase_project_id`, resolvedProjectId);
  if (resolvedDatabaseId) {
    manifest = upsertManifestMetaData(manifest, `${configuredPackageId}.firebase_database_id`, resolvedDatabaseId);
  }
  if (resolvedAuthDomain) {
    manifest = upsertManifestMetaData(manifest, `${configuredPackageId}.firebase_auth_domain`, resolvedAuthDomain);
  }
}

if (resolvedAppId) {
  manifest = upsertManifestMetaData(
    manifest,
    `${configuredPackageId}.firebase_app_id`,
    stringsXmlReady || hasValidGoogleServicesJson ? '@string/google_app_id' : resolvedAppId
  );
}
if (resolvedStorageBucket) {
  manifest = upsertManifestMetaData(
    manifest,
    `${configuredPackageId}.firebase_storage_bucket`,
    stringsXmlReady || hasValidGoogleServicesJson ? '@string/google_storage_bucket' : resolvedStorageBucket
  );
}
if (resolvedSenderId) {
  manifest = upsertManifestMetaData(
    manifest,
    `${configuredPackageId}.gcm_default_sender_id`,
    stringsXmlReady || hasValidGoogleServicesJson ? '@string/gcm_defaultSenderId' : resolvedSenderId
  );
}
manifest = upsertManifestMetaData(manifest, 'firebase_analytics_collection_deactivated', 'true');
fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('[configure-android] Synced Firebase <meta-data> tags in AndroidManifest.xml');

// 6. Verify OAuth client alignment, eliminate debug.keystore SHA-1 drift, & extract SHA-1 / SHA-256 signing fingerprints
const normalizeHexColon = (raw, expectedBytes) => {
  const clean = String(raw || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (clean.length !== expectedBytes * 2) return null;
  return clean.match(/.{2}/g)?.join(':') ?? null;
};

const readKeystoreCert = (ksPath, storepass, alias) => {
  if (!ksPath || !fs.existsSync(ksPath) || !storepass) return null;
  try {
    const args = ['-list', '-v', '-keystore', ksPath, '-storepass', storepass];
    if (alias) args.push('-alias', alias);
    const output = execFileSync('keytool', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const sha1Match = /\bSHA1:\s*([0-9A-Fa-f:]{59})/.exec(output);
    const sha256Match = /\bSHA256:\s*([0-9A-Fa-f:]{95})/.exec(output);
    const sha1 = sha1Match ? normalizeHexColon(sha1Match[1], 20) : null;
    const sha256 = sha256Match ? normalizeHexColon(sha256Match[1], 32) : null;
    if (sha1 || sha256) {
      return { sha1, sha256, tool: 'keytool' };
    }
  } catch {
    // keytool unavailable or keystore unreadable via keytool; fallback to OpenSSL PKCS12 + X509Certificate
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
      if (sha1 || sha256) {
        return { sha1, sha256, tool: 'openssl-x509' };
      }
    }
  } catch {
    // Non-PKCS12 keystore or openssl unavailable
  }
  return null;
};

const projectDebugKsPath = path.join(rootDir, 'debug.keystore');
const defaultAndroidDir = path.join(os.homedir(), '.android');
const defaultDebugKsPath = path.join(defaultAndroidDir, 'debug.keystore');

// Ensure project debug.keystore exists & sync -> ~/.android/debug.keystore to prevent SHA-1 drift
let debugKeystoreSynced = false;
try {
  const ensured = ensureProjectDebugKeystore();
  debugKeystoreSynced = ensured.homeSynced || ensured.action !== 'verified-existing';
  if (ensured.homeSynced || ensured.action !== 'verified-existing') {
    console.log(
      `[configure-android] Unified debug.keystore ready (${ensured.action}, SHA-1=${ensured.sha1}) -> ${ensured.homePath}`
    );
  }
} catch (err) {
  console.warn('[configure-android] Could not ensure/sync unified debug.keystore:', err.message);
}

const inspectKeystoreFingerprints = () => {
  const candidates = [];
  const envKsPath = (process.env.ANDROID_KEYSTORE_PATH || '').trim();
  const envKsPass = (process.env.ANDROID_KEYSTORE_PASSWORD || '').trim();
  const envAlias = (process.env.ANDROID_KEY_ALIAS || '').trim();
  if (envKsPath) {
    const resolved = path.isAbsolute(envKsPath) ? envKsPath : path.resolve(rootDir, envKsPath);
    if (fs.existsSync(resolved)) {
      candidates.push({
        source: 'release-env',
        path: resolved,
        storepass: envKsPass,
        alias: envAlias,
      });
    }
  }
  if (fs.existsSync(projectDebugKsPath)) {
    candidates.push({
      source: 'project-debug',
      path: projectDebugKsPath,
      storepass: 'android',
      alias: 'androiddebugkey',
    });
  }
  if (fs.existsSync(defaultDebugKsPath)) {
    candidates.push({
      source: 'debug-default',
      path: defaultDebugKsPath,
      storepass: 'android',
      alias: 'androiddebugkey',
    });
  }

  for (const ks of candidates) {
    const cert = readKeystoreCert(ks.path, ks.storepass, ks.alias);
    if (cert) {
      return { source: ks.source, keystorePath: ks.path, sha1: cert.sha1, sha256: cert.sha256, tool: cert.tool };
    }
  }
  return null;
};

const detectedCert = inspectKeystoreFingerprints();
const sha1RawInputs = [
  process.env.ANDROID_SHA1_CERT_FINGERPRINTS || '',
  process.env.ANDROID_RELEASE_SHA1_FINGERPRINT || '',
  process.env.ANDROID_DEBUG_SHA1_FINGERPRINT || '',
];
const sha256RawInputs = [
  process.env.ANDROID_SHA256_CERT_FINGERPRINTS || '',
  process.env.ANDROID_RELEASE_SHA256_FINGERPRINT || '',
  process.env.ANDROID_DEBUG_SHA256_FINGERPRINT || '',
];
const envExampleFile = path.join(rootDir, '.env.example');
if (fs.existsSync(envExampleFile)) {
  const envExampleSrc = fs.readFileSync(envExampleFile, 'utf8');
  for (const key of [
    'ANDROID_SHA1_CERT_FINGERPRINTS',
    'ANDROID_RELEASE_SHA1_FINGERPRINT',
    'ANDROID_DEBUG_SHA1_FINGERPRINT',
  ]) {
    const match = new RegExp(`^${key}=(.+)$`, 'm').exec(envExampleSrc);
    if (match?.[1]) sha1RawInputs.push(match[1].trim());
  }
  for (const key of [
    'ANDROID_SHA256_CERT_FINGERPRINTS',
    'ANDROID_RELEASE_SHA256_FINGERPRINT',
    'ANDROID_DEBUG_SHA256_FINGERPRINT',
  ]) {
    const match = new RegExp(`^${key}=(.+)$`, 'm').exec(envExampleSrc);
    if (match?.[1]) sha256RawInputs.push(match[1].trim());
  }
}

let gsAndroidSha1Hashes = [];
if (fs.existsSync(targetGoogleServicesPath)) {
  try {
    const gs = JSON.parse(fs.readFileSync(targetGoogleServicesPath, 'utf8'));
    const client =
      gs?.client?.find((c) => c?.client_info?.android_client_info?.package_name === configuredPackageId) ??
      gs?.client?.[0];
    gsAndroidSha1Hashes = (client?.oauth_client ?? [])
      .filter((o) => o?.client_type === 1 && typeof o?.android_info?.certificate_hash === 'string')
      .map((o) => o.android_info.certificate_hash.trim().toUpperCase())
      .filter((h) => /^[0-9A-F]{40}$/.test(h));
  } catch {
    // already logged above
  }
}

const envSha1List = sha1RawInputs
  .join(',')
  .split(/[\s,;]+/)
  .map((item) => normalizeHexColon(item, 20))
  .filter(Boolean);
const gsSha1ColonList = gsAndroidSha1Hashes
  .map((item) => normalizeHexColon(item, 20))
  .filter(Boolean);
const allSha1 = Array.from(
  new Set([detectedCert?.sha1, ...gsSha1ColonList, ...envSha1List].filter(Boolean))
);
const allSha1Bare = allSha1.map((item) => item.replace(/:/g, ''));

const envSha256List = sha256RawInputs
  .join(',')
  .split(/[\s,;]+/)
  .map((item) => normalizeHexColon(item, 32))
  .filter(Boolean);

const allSha256 = Array.from(
  new Set([detectedCert?.sha256, ...envSha256List].filter(Boolean))
);

const bareDetectedSha1 = detectedCert?.sha1 ? detectedCert.sha1.replace(/:/g, '') : null;
const sha1MatchesGs = Boolean(bareDetectedSha1 && gsAndroidSha1Hashes.includes(bareDetectedSha1));
const sha1Mismatch = Boolean(
  bareDetectedSha1 && gsAndroidSha1Hashes.length > 0 && !sha1MatchesGs
);
const fatalSha1Mismatch = Boolean(
  sha1Mismatch && detectedCert?.source === 'release-env'
);

const primarySha1 = detectedCert?.sha1 ?? allSha1[0] ?? null;
const primarySha256 = detectedCert?.sha256 ?? allSha256[0] ?? null;
const toCleanOrigin = (rawUrl, fallbackUrl) => {
  const candidate = String(rawUrl || '').trim() || fallbackUrl;
  try {
    return new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`).origin;
  } catch {
    return fallbackUrl.replace(/\/+$/, '');
  }
};
const liveSharedAppUrl = toCleanOrigin(
  process.env.SHARED_APP_URL || process.env.VITE_EXTERNAL_SERVER_URL,
  'https://ais-pre-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app'
);
const livePublicAppUrl = toCleanOrigin(
  process.env.PUBLIC_APP_URL ||
    process.env.VITE_PUBLIC_APP_URL ||
    process.env.VITE_FIREBASE_REDIRECT_URL,
  'https://ai-chess-rust.vercel.app'
);
const liveDevAppUrl = toCleanOrigin(
  process.env.APP_URL,
  'https://ais-dev-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app'
);
const oauthRedirectUris = Array.from(
  new Set([
    `https://${resolvedAuthDomain}/__/auth/handler`,
    `https://${resolvedProjectId}.web.app/__/auth/handler`,
    `${livePublicAppUrl}/__/auth/handler`,
    `${livePublicAppUrl}/mobile-auth`,
    `${livePublicAppUrl}/`,
    `${liveSharedAppUrl}/mobile-auth`,
    `${liveSharedAppUrl}/`,
    `${liveDevAppUrl}/`,
    `${configuredPackageId}://auth-complete`,
  ])
);

if (fs.existsSync(stringsXmlPath) && (primarySha1 || primarySha256)) {
  let stringsWithSigning = fs.readFileSync(stringsXmlPath, 'utf8');
  const upsertSigningString = (xml, name, value) => {
    if (!value) return xml;
    const escapedVal = String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const regex = new RegExp(`<string\\s+name="${name}"[^>]*>[\\s\\S]*?<\\/string>`);
    const tag = `<string name="${name}" translatable="false">${escapedVal}</string>`;
    if (regex.test(xml)) return xml.replace(regex, tag);
    return xml.replace('</resources>', `    ${tag}\n</resources>`);
  };
  if (primarySha1) {
    stringsWithSigning = upsertSigningString(stringsWithSigning, 'android_signing_sha1', primarySha1);
  }
  if (allSha1.length > 0) {
    stringsWithSigning = upsertSigningString(stringsWithSigning, 'android_signing_sha1_list', allSha1.join(','));
  }
  if (primarySha256) {
    stringsWithSigning = upsertSigningString(stringsWithSigning, 'android_signing_sha256', primarySha256);
  }
  fs.writeFileSync(stringsXmlPath, stringsWithSigning, 'utf8');
  console.log('[configure-android] Synced android_signing_sha1 & android_signing_sha256 into strings.xml');
}

const fpReport = {
  packageName: configuredPackageId,
  projectId: resolvedProjectId,
  authDomain: resolvedAuthDomain,
  livePublicUrl: livePublicAppUrl,
  liveAppUrl: liveSharedAppUrl,
  liveDevUrl: liveDevAppUrl,
  webOAuthClientId: resolvedWebClientId,
  redirectUris: oauthRedirectUris,
  googleServicesSynced: hasValidGoogleServicesJson,
  debugKeystoreSynced,
  signingFingerprintsSynced: Boolean(primarySha1 && primarySha256),
  keystoreSource: detectedCert?.source ?? 'env-only',
  sha1: primarySha1,
  sha1Bare: primarySha1 ? primarySha1.replace(/:/g, '') : null,
  sha1Fingerprints: allSha1,
  sha1BareFingerprints: allSha1Bare,
  sha256: primarySha256,
  fingerprints: allSha256,
  googleServicesAndroidSha1Count: gsAndroidSha1Hashes.length,
  googleServicesAndroidSha1Hashes: gsAndroidSha1Hashes,
  sha1MatchesGoogleServices: sha1MatchesGs,
  sha1Mismatch,
  generatedAt: new Date().toISOString(),
};

const fpJsonText = JSON.stringify(fpReport, null, 2) + '\n';
fs.writeFileSync(
  path.join(rootDir, 'android', 'signing-fingerprints.json'),
  fpJsonText,
  'utf8'
);
const androidAssetsDir = path.join(androidMainDir, 'assets');
fs.mkdirSync(androidAssetsDir, { recursive: true });
fs.writeFileSync(
  path.join(androidAssetsDir, 'signing-fingerprints.json'),
  fpJsonText,
  'utf8'
);

console.log(
  `[configure-android] OAuth Web Client ID: ${resolvedWebClientId || 'MISSING'} (default_web_client_id synced)`
);
if (detectedCert?.sha1) {
  console.log(
    `[configure-android] Keystore (${detectedCert.source}/${detectedCert.tool}) SHA-1=${detectedCert.sha1} · SHA-256=${detectedCert.sha256 || 'N/A'} · google-services Android OAuth match=${sha1MatchesGs} · total SHA-1 set=${allSha1.length}`
  );
  if (fatalSha1Mismatch) {
    console.error(
      `[configure-android] RELEASE SHA-1 MISMATCH: google-services.json expects [${gsAndroidSha1Hashes.join(', ')}] while release keystore (${detectedCert.source}) has ${bareDetectedSha1}.`
    );
    if (process.env.ALLOW_SHA1_MISMATCH !== '1') {
      process.exitCode = 1;
    }
  } else if (sha1Mismatch) {
    console.warn(
      `[configure-android] Notice: google-services.json binds external SHA-1 [${gsAndroidSha1Hashes.join(', ')}] while fallback ${detectedCert.source} uses ${bareDetectedSha1}. Web OAuth (${resolvedWebClientId}) remains active; pass ANDROID_DEBUG_KEYSTORE_BASE64 / ANDROID_KEYSTORE_BASE64 matching your external keystore for native APK SHA-1 parity.`
    );
  } else if (!sha1MatchesGs) {
    console.warn(
      `[configure-android] Notice: Register SHA-1 (${detectedCert.sha1}) & SHA-256 (${detectedCert.sha256 || 'N/A'}) in Firebase Project Settings -> Android app (${configuredPackageId}) and re-download google-services.json if using native Google Sign-In.`
    );
  }
} else {
  console.log(
    `[configure-android] Signing report written to android/signing-fingerprints.json & assets (SHA-1 count=${allSha1.length}, SHA-256 count=${allSha256.length}).`
  );
}
