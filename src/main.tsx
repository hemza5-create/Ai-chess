import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { MobileAuthBridgePage } from './components/MobileAuthBridgePage.tsx';
import { FirebaseErrorBoundary, FirebaseProvider } from './firebase/FirebaseContext.tsx';
import { LanguageProvider } from './i18n/LanguageContext.tsx';
import { isCapacitorNativeRuntime } from './utils/networkAndServer.ts';
import './index.css';

const isMobileAuthBridgeRoute =
  typeof window !== 'undefined' && window.location.pathname === '/mobile-auth';

if (isCapacitorNativeRuntime()) {
  if ('serviceWorker' in navigator && typeof navigator.serviceWorker?.getRegistrations === 'function') {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          void reg.unregister().catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }
} else if (!isMobileAuthBridgeRoute) {
  const isEmbeddedIframe = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();
  if (!(import.meta.env.DEV && isEmbeddedIframe)) {
    try {
      registerSW({
        immediate: true,
        onRegisterError: () => undefined,
      });
    } catch {
      // Ignore restricted service worker registration environments
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="never">
    {isMobileAuthBridgeRoute ? (
      <LanguageProvider>
        <MobileAuthBridgePage />
      </LanguageProvider>
    ) : (
      <FirebaseErrorBoundary>
        <FirebaseProvider>
          <LanguageProvider>
            <App />
          </LanguageProvider>
        </FirebaseProvider>
      </FirebaseErrorBoundary>
    )}
  </MotionConfig>
);
