/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  const define: Record<string, string> = {};
  const rawExtUrl = (process.env.VITE_EXTERNAL_SERVER_URL ?? '').trim();
  if (rawExtUrl && !/^https?:\/\//i.test(rawExtUrl)) {
    define['import.meta.env.VITE_EXTERNAL_SERVER_URL'] = JSON.stringify('');
  }
  const rawViteId = (process.env.VITE_EXTERNAL_SERVER_ID ?? '').trim();
  const rawServerId = (process.env.EXTERNAL_SERVER_ID ?? '').trim();
  if (
    (rawViteId === 'srv_key_9f8a2c7e' || rawViteId === 'ebd12-cc856') &&
    (!rawServerId || rawServerId === 'cvsu-uci-core-v2')
  ) {
    define['import.meta.env.VITE_EXTERNAL_SERVER_ID'] = JSON.stringify('cvsu-uci-core-v2');
  }
  const rawViteExplain = (process.env.VITE_API_ROUTE_EXPLAIN ?? '').trim();
  if (/\/gemini\//i.test(rawViteExplain) || /^\/api\/v2\/tt$/i.test(rawViteExplain)) {
    define['import.meta.env.VITE_API_ROUTE_EXPLAIN'] = JSON.stringify('/api/v2/coach/explain');
  }

  // Expose strictly client-side runtime package versions (zero secrets or server dependencies)
  const clientSafePackages = [
    'stockfish',
    'firebase',
    'chess.js',
    '@noble/ed25519',
    'react',
    'react-dom',
    'lucide-react',
    'motion',
  ];
  let clientDepsJson = '{"stockfish":"19.0.2"}';
  try {
    const pkgRaw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8');
    const pkgParsed = JSON.parse(pkgRaw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const safeMap: Record<string, string> = {};
    for (const pkgName of clientSafePackages) {
      const ver = pkgParsed.dependencies?.[pkgName] ?? pkgParsed.devDependencies?.[pkgName];
      if (typeof ver === 'string' && ver.trim()) {
        safeMap[pkgName] = ver.trim().replace(/^[\^~>=<\s]+/, '');
      }
    }
    if (Object.keys(safeMap).length > 0) {
      clientDepsJson = JSON.stringify(safeMap);
    }
  } catch {
    // Fallback to stockfish baseline if package.json read is unavailable
  }
  define['import.meta.env.VITE_CLIENT_DEPS_JSON'] = JSON.stringify(clientDepsJson);

  return {
    define,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'stockfish-worker-assets',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const cleanPath = (req.url ?? '').split(/[?#]/)[0].toLowerCase();
            if (
              cleanPath.startsWith('/.env') ||
              cleanPath.startsWith('/.git') ||
              cleanPath === '/server' ||
              cleanPath.startsWith('/server/') ||
              cleanPath === '/server.ts' ||
              cleanPath === '/vite.config.ts' ||
              cleanPath === '/eslint.config.js' ||
              cleanPath === '/package.json' ||
              cleanPath === '/package-lock.json' ||
              cleanPath === '/bun.lock' ||
              cleanPath === '/tsconfig.json' ||
              cleanPath === '/firestore.rules' ||
              cleanPath === '/firestore.rules.test.ts' ||
              cleanPath === '/security_spec.md' ||
              cleanPath === '/walkthrough.md' ||
              cleanPath === '/firebase-blueprint.json' ||
              cleanPath.startsWith('/.stockfish-runtime') ||
              cleanPath.startsWith('/.runtime-data') ||
              cleanPath.endsWith('.map') ||
              cleanPath.endsWith('.pem') ||
              cleanPath.endsWith('.key') ||
              cleanPath.endsWith('.secret')
            ) {
              res.statusCode = 404;
              res.end();
              return;
            }
            next();
          });
          const runtimeDir = path.resolve(__dirname, '.stockfish-runtime');
          const sfBinDir = path.resolve(__dirname, 'node_modules/stockfish/bin');
          const safeFilename = /^stockfish[\w.-]*\.(?:js|wasm)$/;
          server.middlewares.use('/stockfish', (req, res) => {
            const relUrl = (req.url ?? '').split(/[?#]/)[0];
            const cleanName = path.basename(relUrl);
            if (!safeFilename.test(cleanName) || relUrl !== `/${cleanName}`) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ error: 'Invalid Stockfish asset path.' }));
              return;
            }
            const runtimeFile = path.join(runtimeDir, cleanName);
            const bundledFile = path.join(sfBinDir, cleanName);
            const filePath = fs.existsSync(runtimeFile)
              ? runtimeFile
              : fs.existsSync(bundledFile)
              ? bundledFile
              : null;
            if (!filePath) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ error: 'Stockfish asset not found.' }));
              return;
            }
            res.setHeader(
              'Content-Type',
              cleanName.endsWith('.wasm')
                ? 'application/wasm'
                : 'application/javascript; charset=utf-8'
            );
            res.setHeader('Cache-Control', 'no-cache');
            fs.createReadStream(filePath).pipe(res);
          });
        },
        generateBundle() {
          const sfBinDir = path.resolve(__dirname, 'node_modules/stockfish/bin');
          const files = [
            'stockfish-19-lite-single.js',
            'stockfish-19-lite-single.wasm',
            'stockfish-19-lite.js',
            'stockfish-19-lite.wasm',
            'stockfish-19-asm.js',
          ];
          for (const f of files) {
            const src = path.join(sfBinDir, f);
            if (fs.existsSync(src)) {
              this.emitFile({
                type: 'asset',
                fileName: `stockfish/${f}`,
                source: fs.readFileSync(src),
              });
            }
          }
        },
      },
      {
        name: 'production-security-sanitizer',
        apply: 'build',
        generateBundle(_options, bundle) {
          for (const fileName of Object.keys(bundle)) {
            const base = path.basename(fileName).toLowerCase();
            if (
              base.endsWith('.map') ||
              base.startsWith('.env') ||
              base.endsWith('.pem') ||
              base.endsWith('.key') ||
              base.endsWith('.secret')
            ) {
              delete bundle[fileName];
            }
          }
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'apple-touch-icon.png',
          'favicon-32x32.png',
          'assets/chess_legends_banner.jpg',
          'assets/chess_bg_ultrahd.jpg',
          'assets/algeria_waving_flag.jpg',
        ],
        manifest: {
          id: '/',
          name: 'رَصْد الشطرنج — Stockfish UCI',
          short_name: 'رصد الشطرنج',
          description:
            'منصة تحليل شطرنج متكاملة مع محرك Stockfish 19 عبر UCI ونسب الفوز المئوية والتدريب التفاعلي على الافتتاحيات والألغاز والتكتيكات وشرح صوتي ذكي.',
          theme_color: '#0B0E14',
          background_color: '#0B0E14',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          dir: 'rtl',
          lang: 'ar',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,wasm}'],
          globIgnores: [
            '**/stockfish/stockfish-19-single.wasm',
            '**/stockfish/stockfish-19.wasm',
            '**/stockfish/stockfish-19-lite.wasm',
            '**/stockfish/stockfish-19-asm.js',
            '**/dev-dist/**',
            '**/*.map',
          ],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallbackDenylist: [
            /^\/api(?:\/|$)/,
            /^\/__\//,
            /^\/ws\//,
            /^\/stockfish\//,
            /^\/\.well-known\//,
            /^\/(?:healthz|_ah\/health)$/i,
          ],
          runtimeCaching: [
            {
              urlPattern: /^\/api(?:\/.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/ws\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/\.well-known\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/(?:healthz|_ah\/health)$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/__\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/stockfish\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'stockfish-wasm-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: process.env.DISABLE_HMR === 'true' ? false : undefined,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    css: {
      devSourcemap: true,
    },
    build: {
      target: 'es2022',
      minify: 'oxc',
      cssMinify: 'lightningcss',
      cssCodeSplit: true,
      sourcemap: false,
      reportCompressedSize: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('antiReverseGuard')) {
              return 'security-core';
            }
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'firebase-sdk';
            }
            return undefined;
          },
        },
      },
    },
  };
});
