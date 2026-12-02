# Security Summary

**Reviewed Files**: 7
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unauthenticated Guest ID Room Bypass | `firestore.rules` | 50 | `isActorId` and `isMatchSideActor` accepted unauthenticated `plr_*` identifiers, allowing unsigned clients to create rooms, join matches, submit moves, and claim queue slots. | High | Fixed | Removed guest `plr_*` bypasses from `firestore.rules` and `OnlinePlayPage.tsx`; all room creation, matchmaking, seat joins, and match writes now strictly require `request.auth != null && request.auth.uid == uid`, prompting sign-in in the UI when signed out. |
| Server Move Validation & Profile Auth Bypass | `server.ts` | 1224, 1346 | `POST /api/v2/chess/validate-move` skipped Firebase ID token verification whenever `X-Firebase-Id-Token` or `whiteUid`/`blackUid` were omitted, and `GET /api/v2/online/bootstrap` only checked server ID headers. | High | Fixed | Required verified caller tokens on bootstrap, mandatory `X-Firebase-Id-Token` verification on `/api/v2/online/profile` (`uid` must match `playerId`), and strict `whiteUid`/`blackUid` + Firebase turn-ownership checks on `/api/v2/chess/validate-move`. |
| WebSocket Session Impersonation & Private Room Exposure | `server/onlineChessHub.ts` | 673, 980 | WebSocket `hello` trusted client-supplied `playerId` without checking a Firebase ID token, and `join_room` allowed joining or spectating private rooms by internal `roomId`. | High | Fixed | Wired `verifyFirebaseIdToken` into `OnlineChessHub` `hello` handshake (deriving `playerId` exclusively from verified `uid`), and blocked non-participant `roomId` or spectator joins on private rooms unless using the exact 6-character invite code while `waiting`. |
| Private Match Probing & Unbound Room Creation | `firestore.rules` | 452, 488, 704 | Unauthenticated callers could read `isPrivate == true` waiting rooms or look up `/roomCodes/{code}`, and `waiting` matches did not verify atomic `/roomCodes/{code}` binding at creation time. | Medium | Fixed | Restricted `/roomCodes/{code}` `allow get` and `isPrivate == true` match reads to signed-in callers, blocked non-participant `match_` / spectator joins on private cloud rooms, and enforced `existsAfter`/`getAfter` `/roomCodes/{code}` binding on `waiting` match creation. |
| Client-Supplied Elo & Clock Manipulation | `firestore.rules` | 70, 474, 496 | Match and queue creation accepted arbitrary Elo values within broad bounds (`400..3500`) and any initial clock up to 2 hours regardless of `timeControlId`. | Medium | Fixed | Added `expectedPlayerElo(uid)` matching `/rankings/{uid}.elo` (or `1200`) and `initialTimeMsForControl(timeControlId)` on match creation and seat joins. |
| Self-Winner Resignation, Draw, Queue & Rating Guards | `firestore.rules` | 259, 427, 633 | Previous match termination and queue rules required stronger ownership, timestamp, and `bestElo`/`streak` validation. | High | Fixed | Preserved opponent-only resignation/abandonment winners, opposite-side `drawOfferBy`, server timestamp timeout verification, atomic `getAfter` queue pairing, and replay-proof `appliedMatches` Elo/streak progression. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Mandatory Firebase App Auth & Listeners | `src/App.tsx`, `src/components/AuthModal.tsx`, `src/components/OnlinePlayPage.tsx`, `firestore.rules` | Workspace entry enforces Firebase Auth (`authReady` + signed-in `firebaseUser`) via mandatory `AuthModal`, Firestore `onSnapshot` listeners attach strictly after sign-in, and all user/match collections (`/rankings`, `/matches`, `/matchmakingQueue`, `/roomCodes`) enforce `request.auth != null`. |
| Signed-In Cloud Room Flows | `src/firebase/cloudMatchmakingService.ts`, `src/components/OnlinePlayPage.tsx`, `src/components/AuthModal.tsx` | Every cloud room mutation verifies `auth.currentUser?.uid`, fetches authoritative Elo from `rankings`, and requires a Firebase ID token for `/api/v2/chess/validate-move`. |
| Firestore Default Deny & Admin Isolation | `firestore.rules` | Global catch-all `allow read, write: if false;`, explicit `/admins/{uid}` read-own/deny-write rule requiring `email_verified == true`, and strict `keys().hasOnly(...)` schema allowlists without PII. |
| First-Startup Runtime Provisioning | `server/startupBootstrap.ts` | Confined workspace path verification, non-destructive exclusive creation (`flag: 'wx'`, `0o600` for state JSON), symlink rejection, and static middleware dotfile blocking without generating plaintext secrets. |
| API Keys, Headers & RTMP Relay | `server.ts`, `vite.config.ts`, `server/rtmpRelayHub.ts` | Secrets remain in `process.env`, never in `VITE_*` variables or production sourcemaps; Helmet headers, strict CORS origins, rate limiting, `chess.js` move verification, and SSRF-hardened FFmpeg spawning remain active. |

---

## PoC Verification

### Unauthenticated Guest Room Creation & Server Move Validation Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication & Room Ownership Enforcement |
| Impact | High |
| Affected File | `firestore.rules:50-56`, `server.ts:1346-1391`, `server/onlineChessHub.ts:673-716` |
| Test Scenario | 1) An unsigned client attempts to create `/matches/match_spoof` using `createdByUid: "plr_attacker123"`. 2) A client with a valid channel token calls `POST /api/v2/chess/validate-move` without `X-Firebase-Id-Token` or sends a WebSocket `hello` frame claiming another user's `playerId`. |

#### How It Was Fixed
Removed the unauthenticated `plr_*` guest bypass in `firestore.rules`, required signed-in Firebase UID matching across client and Firestore room flows, enforced mandatory `X-Firebase-Id-Token` + turn-color UID verification in `server.ts`, and bound `OnlineChessHub` WebSocket sessions exclusively to the verified Firebase UID.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `plr_*` write arrives at `/matches/{matchId}` `allow create` (`firestore.rules:468-471`) | Calls `isActorId(incoming().createdByUid)` at `firestore.rules:50-52` -> `isSignedIn()` is `false` -> **PERMISSION_DENIED** |
| 2 | Unsigned or mismatched `POST /api/v2/chess/validate-move` arrives at `server.ts:1303` | `requireVerifiedCaller` checks channel token (`server.ts:505`), then `server.ts:1349-1376` rejects missing/invalid `whiteUid`/`blackUid` (`400`), missing/invalid `X-Firebase-Id-Token` (`401`), or turn-color UID mismatch (`403`) |
| 3 | WebSocket `hello` arrives at `server/onlineChessHub.ts:660` with missing token or mismatched `playerId` | `verifyFirebaseIdToken` (`server/onlineChessHub.ts:676-709`) sends `unauthorized_firebase_auth` / `player_identity_mismatch` and closes socket (`4001` / `4003`); private `join_room` without a valid waiting invite code returns `room_access_denied` (`980-990`) |

#### Conclusion
**Fix Verified** - Verified via `@firebase/eslint-plugin-security-rules`, deployed to Firebase via `DeployRules`, and confirmed across TypeScript type-checking and Vite production bundling.
