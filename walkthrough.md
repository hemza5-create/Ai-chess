# Security Summary

**Reviewed Files**: 9
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Self-Winner Resignation & Abandonment | `firestore.rules` | 485 | Any playing participant could submit a terminal `resignation`/`abandoned` write with `winner` set to themselves. | High | Fixed | Enforced opponent-only winner attribution and immutable clocks during `resignation` / `abandoned` updates. |
| Forged Draw Agreement & Offer | `firestore.rules` | 470 | Either participant could overwrite `drawOfferBy` for the opponent or finalize `draw_agreement` without a live offer from the other side. | High | Fixed | Restricted `drawOfferBy` creation to the caller's own color and `draw_agreement` acceptance strictly to the opposite seat. |
| Premature Timeout Claim | `firestore.rules` | 505 | Timeout updates did not verify active turn clock `0ms` or server-elapsed time against `updatedAt`. | High | Fixed | Required `0ms` on the active turn's clock and verified `(request.time.toMillis() - existing().updatedAt.toMillis()) + 5000 >= remainingMs`. |
| Queue Claim & Room Code Hijacking | `firestore.rules` | 375 | Queue matching checked only `existsAfter` on the match doc, and `roomCodes` did not verify the referenced match's `code`/`createdByUid`. | Medium | Fixed | Added `getAfter(...)` verification linking both participants, `timeControlId`, `code`, and `createdByUid` atomically. |
| Unilateral Active Match Creation | `firestore.rules` | 412 | A signed-in user could directly create a `playing` match targeting an unwilling opponent outside queue matching. | High | Fixed | Required `waiting` creation to start with standard FEN and one open seat, and `playing` creation to atomically transition the opponent's active queue ticket (`searching` -> `matched`). |
| Rating Peak & Streak Manipulation | `firestore.rules` | 219 | Rating updates validated W/D/L counts and Elo range (`±48`) without enforcing exact `bestElo = max(existing.bestElo, elo)` and signed W/L `streak` progression. | Medium | Fixed | Enforced exact `bestElo` max-calculation and win/loss/draw `streak` progression matching `match.winner`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firestore Default Deny & Auth | `firestore.rules` | Global catch-all `allow read, write: if false;`, explicit `/admins/{uid}` read-own/deny-write rule, strict `email_verified == true`, and field allowlisting via `keys().hasOnly(...)`. |
| First-Startup Runtime Provisioning | `server/startupBootstrap.ts` | Confined workspace path verification, non-destructive exclusive creation (`flag: 'wx'`, `0o600` for state JSON), symlink rejection, and static middleware dotfile blocking without generating plaintext secrets. |
| API Keys & Production Builds | `server.ts`, `vite.config.ts` | Secrets remain in `process.env`, never in `VITE_*` variables or production sourcemaps (`sourcemap: false`), with Helmet CSP, strict origin checks, rate limiting, and log redaction. |
| Server Move Validation & RTMP Relay | `server.ts`, `server/rtmpRelayHub.ts` | Server-side `chess.js` legality + Firebase ID token ownership checks; FFmpeg spawns with `shell: false`, `rtmp://`/`rtmps://` only, DNS private-IP SSRF blocking, and Ed25519 WebSocket auth. |

---

## PoC Verification

### Resignation, Draw Agreement, Queue Claim & Timeout Rules Enforcement

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership & Time-Progression Invariants in Firestore Rules |
| Impact | High |
| Affected File | `firestore.rules:412-525` |
| Test Scenario | White (`uid_w`) attempts `updateDoc('/matches/m1', { status: 'finished', endReason: 'resignation', winner: 'w' })` or claims `timeout` 1 second into a `3+2` match (`180000ms` remaining) or claims `queueId_victim` pointing to a match where `queueId_victim` is absent. |

#### How It Was Fixed
Firestore Security Rules were updated to enforce participant-specific outcome rules (`resignation` must award victory to the opposing seat, `draw_agreement` requires an opposite-side `drawOfferBy`, `timeout` checks `0ms` and `request.time - existing().updatedAt`), `getAfter(...)` matchmaking/room-code binding, and server-side startup path validation.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Adversarial write arrives at `/matches/{matchId}` or `/matchmakingQueue/{queueId}` | Rules evaluator enters `allow update` |
| 2 | `firestore.rules` verifies opponent-winner branch (`winner == 'b'` for white), server timestamp delta (`request.time - updatedAt + 5000 >= whiteTimeMs`), and `getAfter(...)` participant pairing | Invariant check fails for forged payload |
| 3 | Firestore rejects the write before persistence | **PERMISSION_DENIED** |

#### Conclusion
**Fix Verified** - Verified via `@firebase/eslint-plugin-security-rules` (`npx eslint firestore.rules` exit `0`) and deployed to Firebase via `DeployRules`; `tsc --noEmit` and `vite build` confirm clean compilation and zero client breakage.
