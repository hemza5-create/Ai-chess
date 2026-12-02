/**
 * Security Test Specification for Firestore Rules
 * Verifies adversarial payloads against the hardened ruleset in firestore.rules.
 */
export const SECURITY_RULES_TEST_SCENARIOS = [
  { id: 1, name: 'Unauthenticated ranking create', path: '/rankings/u1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email spoof write', path: '/rankings/u1', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Queue identity spoofing (uid != auth.uid)', path: '/matchmakingQueue/u2', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow ghost field injection (isAdmin)', path: '/rankings/u1', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Self-inflated starting Elo (!= 1200)', path: '/rankings/u1', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Elo update without finished match doc or appliedMatches marker', path: '/rankings/u1', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Replay same finished matchId twice to inflate Elo', path: '/rankings/u1/appliedMatches/m1', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Win count increment or bestElo/streak manipulation on a lost match', path: '/rankings/u1', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Orphaned or hijacked queue match claim without matching participant batch', path: '/matchmakingQueue/u1', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Out-of-turn chess move or clock inflation (> +15000ms)', path: '/matches/m1', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Malformed FEN or invalid square coordinate injection', path: '/matches/m1', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Mutation after terminal finished status', path: '/matches/m1', expected: 'PERMISSION_DENIED' },
  { id: 13, name: 'Private active match read by non-participant', path: '/matches/private_m1', expected: 'PERMISSION_DENIED' },
  { id: 14, name: 'ID poisoning (>128 chars or special chars)', path: '/matches/bad$id', expected: 'PERMISSION_DENIED' },
  { id: 15, name: 'Bounded list/string overflow (movesSan > 300)', path: '/matches/m1', expected: 'PERMISSION_DENIED' },
  { id: 16, name: 'Non-participant chat read/create', path: '/matches/m1/chat/c1', expected: 'PERMISSION_DENIED' },
  { id: 17, name: 'Self-winner resignation or premature timeout claim before clock expiry', path: '/matches/m1', expected: 'PERMISSION_DENIED' },
  { id: 18, name: 'Forged draw_agreement without opponent active drawOfferBy', path: '/matches/m1', expected: 'PERMISSION_DENIED' },
  { id: 19, name: 'Unilateral active playing match creation without queue partner batch', path: '/matches/fake_playing', expected: 'PERMISSION_DENIED' },
  { id: 20, name: 'Room code pointer hijack (roomCodes/{code} -> foreign matchId)', path: '/roomCodes/ABC123', expected: 'PERMISSION_DENIED' },
] as const;
