# Security & Architecture Summary

**Reviewed Files**: 22
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unauthenticated Guest ID Room Bypass | `firestore.rules` | 50 | `isActorId` and `isMatchSideActor` accepted unauthenticated `plr_*` identifiers, allowing unsigned clients to create rooms, join matches, submit moves, and claim queue slots. | High | Fixed | Removed guest `plr_*` bypasses from `firestore.rules` and `OnlinePlayPage.tsx`; all room creation, matchmaking, seat joins, and match writes now strictly require `request.auth != null && request.auth.uid == uid`, prompting sign-in in the UI when signed out. |
| Concurrent Account Login / Multi-Session Use | `firestore.rules`, `src/firebase/sessionLockService.ts`, `src/firebase/FirebaseContext.tsx`, `server/onlineChessHub.ts` | 735, 190 | The same signed-in account could open multiple concurrent sessions across devices, browsers, tabs, or WebSocket clients simultaneously. | High | Fixed | Added `/userSessions/{uid}` single-active-session lease rules (`40s` TTL), `BroadcastChannel` + `localStorage` same-browser tab ownership guard, transactional lock claims/heartbeats in `FirebaseContext`, and WS `sessionId` uniqueness (`4009` / `account_already_in_use`) in `OnlineChessHub`. |
| Stale Rooms After Resignation or Abandonment | `src/components/OnlinePlayPage.tsx`, `src/firebase/cloudMatchmakingService.ts`, `server/onlineChessHub.ts` | 1874, 2890 | Finished or abandoned rooms could linger in lobby queries or retain stale room-code/chat documents if a player left, resigned, or signed out mid-match. | Medium | Fixed | Immediately terminated active matches on resignation/departure/sign-out (`forfeitOrCleanupMatchNow`), excluded `status === 'finished'` from public lobby room lists, and auto-deleted finished `/matches/{matchId}`, `/roomCodes/{code}`, and chat subcollections. |
| Server Move Validation & Profile Auth Bypass | `server.ts` | 1224, 1346 | `POST /api/v2/chess/validate-move` skipped Firebase ID token verification whenever `X-Firebase-Id-Token` or `whiteUid`/`blackUid` were omitted, and `GET /api/v2/online/bootstrap` only checked server ID headers. | High | Fixed | Required verified caller tokens on bootstrap, mandatory `X-Firebase-Id-Token` verification on `/api/v2/online/profile` (`uid` must match `playerId`), and strict `whiteUid`/`blackUid` + Firebase turn-ownership checks on `/api/v2/chess/validate-move`. |
| WebSocket Session Impersonation & Private Room Exposure | `server/onlineChessHub.ts` | 673, 980 | WebSocket `hello` trusted client-supplied `playerId` without checking a Firebase ID token, and `join_room` allowed joining or spectating private rooms by internal `roomId`. | High | Fixed | Wired `verifyFirebaseIdToken` into `OnlineChessHub` `hello` handshake (deriving `playerId` exclusively from verified `uid`), and blocked non-participant `roomId` or spectator joins on private rooms unless using the exact 6-character invite code while `waiting`. |
| Private Match Probing & Unbound Room Creation | `firestore.rules` | 452, 488, 704 | Unauthenticated callers could read `isPrivate == true` waiting rooms or look up `/roomCodes/{code}`, and `waiting` matches did not verify atomic `/roomCodes/{code}` binding at creation time. | Medium | Fixed | Restricted `/roomCodes/{code}` `allow get` and `isPrivate == true` match reads to signed-in callers, blocked non-participant `match_` / spectator joins on private cloud rooms, and enforced `existsAfter`/`getAfter` `/roomCodes/{code}` binding on `waiting` match creation. |
| Client-Supplied Elo & Clock Manipulation | `firestore.rules` | 70, 474, 496 | Match and queue creation accepted arbitrary Elo values within broad bounds (`400..3500`) and any initial clock up to 2 hours regardless of `timeControlId`. | Medium | Fixed | Added `expectedPlayerElo(uid)` matching `/rankings/{uid}.elo` (or `1200`) and `initialTimeMsForControl(timeControlId)` on match creation and seat joins. |
| Self-Winner Resignation, Draw, Queue & Rating Guards | `firestore.rules` | 259, 427, 633 | Previous match termination and queue rules required stronger ownership, timestamp, and `bestElo`/`streak` validation. | High | Fixed | Preserved opponent-only resignation/abandonment winners, opposite-side `drawOfferBy`, server timestamp timeout verification, atomic `getAfter` queue pairing, and replay-proof `appliedMatches` Elo/streak progression. |
| Account Display Name Synchronization Drift | `src/firebase/firebaseApp.ts`, `src/firebase/FirebaseContext.tsx`, `src/components/OnlinePlayPage.tsx` | 222, 474, 2482 | Saving a new player name in `OnlinePlayPage` updated `localStorage` and `/rankings/{uid}` without updating `auth.currentUser.displayName`, leaving header account badges stale. | Low | Fixed | Added `updateFirebaseDisplayName` + `updateAccountDisplayName` in `FirebaseContext` and synced `auth.currentUser.displayName` and `cloudSelfProfile` on profile save and sign-in. |
| Firestore Watch State Crash (`b815`/`ca9`) & Keepalive Churn | `src/firebase/firebaseApp.ts`, `src/firebase/FirebaseContext.tsx`, `src/components/OnlinePlayPage.tsx` | 91, 110, 1456 | `persistentMultipleTabManager()` IndexedDB watch target state desynchronized under `onAuthStateChanged` / `onSnapshot` re-subscription churn and 30s unconditional `enableNetwork()` + `getDocFromServer()` polling. | High | Fixed | Switched Firestore to `memoryLocalCache()`, checked connectivity before calling `enableNetwork()`, stabilized `recheckCloudConnection` and `onSnapshot` effects with ref-backed callbacks and primitive dependencies, removed healthy-state `getDocFromServer` polling, added a 2.5s cooldown on timeout claims, and excluded SDK assertion errors from snapshot retry loops. |
| DOM Container Reset Hygiene | `src/components/HumanVerificationGate.tsx` | 207, 238 | Turnstile and reCAPTCHA mount cleanup cleared the container using `.innerHTML = ''`. | Low | Fixed | Replaced `.innerHTML = ''` with `.replaceChildren()`, eliminating all `innerHTML` assignments across `src/`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Guest Entry, Email Auth & Single Active Session | `src/App.tsx`, `src/firebase/FirebaseContext.tsx`, `src/firebase/sessionLockService.ts`, `src/components/AuthModal.tsx` | Visitors enter directly into analysis, coaching, puzzles, and public lobby/leaderboard views without mandatory registration, while room creation, matchmaking queue claims, seat joins, and `/api/v2/chess/validate-move` require Email/Password sign-in, enforce `auth.currentUser?.uid`, and block concurrent logins on the same account via `/userSessions/{uid}` + `BroadcastChannel` + WS `4009`. |
| Firestore Default Deny & Admin Isolation | `firestore.rules` | Global catch-all `allow read, write: if false;`, explicit `/admins/{uid}` read-own/deny-write rule requiring `email_verified == true`, public non-PII reads on `/rankings` & `isPrivate == false` matches only, and strict `keys().hasOnly(...)` schema allowlists. |
| Android Packaging, Signing & Firebase Gradle Setup | `.github/workflows/deno.yml`, `scripts/configure-android.mjs`, `scripts/verify-mobile-signing.mjs`, `capacitor.config.json` | Focused Android-only CI pipeline syncing `versionName`/`versionCode` from `package.json`, enforcing `usesCleartextTraffic="false"` and `network_security_config.xml`, configuring v1–v4 APK/AAB signing, and wiring `com.google.gms.google-services` + Firebase BoM SDKs (`firebase-analytics`, `firebase-auth`, `firebase-firestore`). |
| First-Startup Runtime Provisioning & Route Integrity | `server/startupBootstrap.ts`, `server.ts`, `vite.config.ts` | Confined workspace path verification, non-destructive exclusive creation (`flag: 'wx'`, `0o600` for state JSON), symlink rejection, static middleware dotfile blocking, API/Stockfish 404 guards preventing SPA HTML fallback leakage, and conflict-free `/api/*` & `/healthz` routing. |
| API Keys, Headers & Bot Verification | `server.ts`, `vite.config.ts`, `src/components/HumanVerificationGate.tsx` | Secrets remain in `process.env`, never in `VITE_*` variables or production sourcemaps; Helmet headers, strict CORS origins, rate limiting, `chess.js` move verification, and Turnstile/reCAPTCHA/proof human verification remain active. |

---

## PoC Verification

### Unauthenticated Guest Room Creation & Server Move Validation Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication & Room Ownership Enforcement |
| Impact | High |
| Affected File | `firestore.rules:50-56`, `server.ts:1346-1391`, `server/onlineChessHub.ts:673-716` |
| Test Scenario | 1) An unsigned client attempts to create `/matches/match_spoof` using `createdByUid: "plr_attacker123"`. 2) A second client attempts concurrent `/userSessions/{uid}` or WebSocket `hello` login while an active session lease exists. |

#### How It Was Fixed
Removed the unauthenticated `plr_*` guest bypass in `firestore.rules`, required signed-in Firebase UID matching across client and Firestore room flows, enforced mandatory `X-Firebase-Id-Token` + turn-color UID verification in `server.ts`, bound `OnlineChessHub` WebSocket sessions exclusively to the verified Firebase UID + unique `sessionId`, and gated active accounts with `/userSessions/{uid}` lease rules.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `plr_*` write arrives at `/matches/{matchId}` `allow create` (`firestore.rules:468-471`) | Calls `isActorId(incoming().createdByUid)` at `firestore.rules:50-52` -> `isSignedIn()` is `false` -> **PERMISSION_DENIED** |
| 2 | Unsigned or mismatched `POST /api/v2/chess/validate-move` arrives at `server.ts:1303` | `requireVerifiedCaller` checks channel token (`server.ts:505`), then `server.ts:1349-1376` rejects missing/invalid `whiteUid`/`blackUid` (`400`), missing/invalid `X-Firebase-Id-Token` (`401`), or turn-color UID mismatch (`403`) |
| 3 | WebSocket `hello` arrives at `server/onlineChessHub.ts:660` with missing token, mismatched `playerId`, or duplicate `sessionId` | `verifyFirebaseIdToken` / active session check closes socket (`4001` / `4003` / `4009` `account_already_in_use`); private `join_room` without a valid waiting invite code returns `room_access_denied` |

#### Conclusion
**Fix Verified** - Verified via `@firebase/eslint-plugin-security-rules`, deployed to Firebase via `DeployRules`, checked with `scripts/verify-mobile-signing.mjs`, and confirmed across TypeScript type-checking (`tsc --noEmit`) and Vite production bundling (`vite build`).
