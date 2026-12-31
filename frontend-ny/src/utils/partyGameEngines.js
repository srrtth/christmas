/**
 * Pure, zero-dependency live party game engines shared by Admin controllers,
 * Projector views, and Node.js adversarial tests.
 *
 * Covers:
 * - Knockout brackets (Arm wrestling Men/Women, Talayana Adi)
 * - Balloon Addi stopwatch (90s cap, fastest burst wins, DNF = no place)
 * - Memory game (26 cards / 13 pairs, 3-4 even random groups, +2/pair, Final)
 * - Gaming Couch groups-of-8 (Party Cars, Chowboys)
 * - Blindfold photo elimination game
 */

export const POINTS = {
  FIRST: 5,
  SECOND: 3,
  THIRD: 1,
};

export const BALLOON_MAX_MS = 90000;

export const DEFAULT_MEMORY_SIGNS = [
  { id: 'head-spinner', image: './memory/head-spinner.jpg?v=2', symbol: '01', label: 'Head Spinner', color: '#EAB308', bg: '#F6F6F4' },
  { id: 'counter-top', image: './memory/counter-top.jpg?v=2', symbol: '02', label: 'Counter Top', color: '#F43F5E', bg: '#F6F6F4' },
  { id: 'wheelbarrow', image: './memory/wheelbarrow.jpg?v=2', symbol: '03', label: 'Wheelbarrow', color: '#F59E0B', bg: '#F6F6F4' },
  { id: 'lap-dance', image: './memory/lap-dance.jpg?v=2', symbol: '04', label: 'Lap Dance', color: '#38BDF8', bg: '#F6F6F4' },
  { id: 'vertical-split', image: './memory/vertical-split.jpg?v=2', symbol: '05', label: 'Vertical Split', color: '#C084FC', bg: '#F6F6F4' },
  { id: 'octolust', image: './memory/octolust.jpg?v=2', symbol: '06', label: 'Octolust', color: '#2DD4BF', bg: '#F6F6F4' },
  { id: 'pillow-pump', image: './memory/pillow-pump.jpg?v=2', symbol: '07', label: 'Pillow Pump', color: '#FB923C', bg: '#F6F6F4' },
  { id: 'row-your-boat', image: './memory/row-your-boat.jpg?v=2', symbol: '08', label: 'Row Your Boat', color: '#F472B6', bg: '#F6F6F4' },
  { id: 'stairway', image: './memory/stairway.jpg?v=2', symbol: '09', label: 'Stairway', color: '#22D3EE', bg: '#F6F6F4' },
  { id: 'tree-huggers', image: './memory/tree-huggers.jpg?v=2', symbol: '10', label: 'Tree Huggers', color: '#10B981', bg: '#F6F6F4' },
  { id: 'sixty-nine', image: './memory/sixty-nine.jpg?v=2', symbol: '11', label: 'Sixty-Nine', color: '#EF4444', bg: '#F6F6F4' },
  { id: 'making-bed', image: './memory/making-bed.jpg?v=2', symbol: '12', label: 'Making the Bed', color: '#6366F1', bg: '#F6F6F4' },
  { id: 'supernova', image: './memory/supernova.jpg?v=2', symbol: '13', label: 'Supernova', color: '#D946EF', bg: '#F6F6F4' },
];

const LEGACY_SIGN_IDS = [
  'star', 'heart', 'crown', 'bolt', 'moon', 'umbrella', 'music',
  'anchor', 'flame', 'flower', 'ball', 'target', 'diamond',
];

export function resolveMemorySign(signId) {
  const direct = DEFAULT_MEMORY_SIGNS.find((s) => s.id === signId);
  if (direct) return direct;
  const legacyIdx = LEGACY_SIGN_IDS.indexOf(signId);
  if (legacyIdx >= 0) return DEFAULT_MEMORY_SIGNS[legacyIdx];
  return DEFAULT_MEMORY_SIGNS[0];
}

export function shuffle(list, rng = Math.random) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Splits players randomly into `numGroups` as evenly as possible.
 * e.g. 15 into 3 -> [5,5,5]; 20 into 4 -> [5,5,5,5]; 17 into 4 -> [5,4,4,4].
 */
export function splitIntoEvenGroups(playerIds, numGroups, rng = Math.random) {
  const unique = Array.from(new Set((playerIds || []).filter(Boolean)));
  const k = Math.max(1, Math.min(numGroups, unique.length));
  const shuffled = shuffle(unique, rng);
  const groups = Array.from({ length: k }, () => []);
  shuffled.forEach((uid, idx) => {
    groups[idx % k].push(uid);
  });
  return groups;
}

/* ==================== 1. KNOCKOUT BRACKET ENGINE ==================== */

function cloneKnockoutForHistory(state) {
  return {
    phase: state.phase,
    participants: state.participants.slice(),
    rounds: state.rounds.map((r) => ({
      name: r.name,
      matches: r.matches.map((m) => ({ ...m })),
    })),
    thirdPlaceMatch: state.thirdPlaceMatch ? { ...state.thirdPlaceMatch } : null,
    places: { ...state.places },
  };
}

function roundLabel(playerCount) {
  if (playerCount === 2) return 'Final';
  if (playerCount === 3) return 'Semi-final';
  if (playerCount === 4) return 'Semi-finals';
  if (playerCount <= 8) return 'Quarter-finals';
  return 'Round of ' + playerCount;
}

function buildRound(playerIds, roundIndex, rng) {
  const pool = shuffle(playerIds, rng);
  const matches = [];
  let byePlayer = null;
  if (pool.length % 2 === 1) {
    // Odd count -> pick 1 random player to get a bye
    byePlayer = pool.pop();
  }
  for (let i = 0; i < pool.length; i += 2) {
    matches.push({
      id: `r${roundIndex}_m${matches.length + 1}`,
      p1: pool[i],
      p2: pool[i + 1],
      bye: false,
      winner: null,
      loser: null,
    });
  }
  if (byePlayer) {
    matches.push({
      id: `r${roundIndex}_bye`,
      p1: byePlayer,
      p2: null,
      bye: true,
      winner: byePlayer,
      loser: null,
    });
  }
  return {
    name: roundLabel(playerIds.length),
    matches,
  };
}

export function createKnockoutState(playerIds, rng = Math.random) {
  const participants = Array.from(new Set((playerIds || []).filter(Boolean)));
  if (participants.length < 2) {
    throw new Error('Select at least 2 players to draw knockout matches.');
  }
  return {
    phase: 'bracket',
    participants,
    rounds: [buildRound(participants, 1, rng)],
    thirdPlaceMatch: null,
    places: { first: null, second: null, third: null },
    history: [],
  };
}

export function pickKnockoutWinner(state, matchId, winnerId, rng = Math.random) {
  if (!state || state.phase === 'done') return state;
  const next = cloneKnockoutForHistory(state);
  const history = [...(state.history || []), cloneKnockoutForHistory(state)].slice(-25);

  // Check if picking winner of 3rd-place playoff
  if (next.thirdPlaceMatch && next.thirdPlaceMatch.id === matchId) {
    const tm = next.thirdPlaceMatch;
    if (winnerId !== tm.p1 && winnerId !== tm.p2) return state;
    tm.winner = winnerId;
    tm.loser = winnerId === tm.p1 ? tm.p2 : tm.p1;
    next.places.third = winnerId;
    const finalRound = next.rounds[next.rounds.length - 1];
    const finalDone = finalRound.matches.every((m) => Boolean(m.winner));
    if (finalDone && next.places.first) {
      next.phase = 'done';
    }
    return { ...next, history };
  }

  // Locate match in active (latest) round
  const curIdx = next.rounds.length - 1;
  const curRound = next.rounds[curIdx];
  const match = curRound.matches.find((m) => m.id === matchId);
  if (!match || match.bye) return state;
  if (winnerId !== match.p1 && winnerId !== match.p2) return state;

  match.winner = winnerId;
  match.loser = winnerId === match.p1 ? match.p2 : match.p1;

  const allResolved = curRound.matches.every((m) => Boolean(m.winner));
  if (!allResolved) {
    return { ...next, history };
  }

  // This round is completely decided!
  const winners = curRound.matches.map((m) => m.winner);
  const nonByeMatches = curRound.matches.filter((m) => !m.bye);

  if (winners.length === 1) {
    // Final just finished -> assign 1st & 2nd
    next.places.first = match.winner;
    next.places.second = match.loser;
    // Done if no pending 3rd place match (or it's already resolved)
    if (!next.thirdPlaceMatch || next.thirdPlaceMatch.winner) {
      next.phase = 'done';
    }
  } else if (winners.length === 2 && nonByeMatches.length === 2) {
    // Classic Semi-finals (4 players -> 2 winners + 2 losers)
    next.rounds.push({
      name: 'Final',
      matches: [
        {
          id: `r${next.rounds.length + 1}_final`,
          p1: winners[0],
          p2: winners[1],
          bye: false,
          winner: null,
          loser: null,
        },
      ],
    });
    next.thirdPlaceMatch = {
      id: `r${next.rounds.length}_3rd`,
      p1: nonByeMatches[0].loser,
      p2: nonByeMatches[1].loser,
      winner: null,
      loser: null,
    };
  } else if (winners.length === 2 && nonByeMatches.length === 1) {
    // 3-player round (1 match + 1 bye): match loser takes 3rd directly; winner vs bye in Final
    next.places.third = nonByeMatches[0].loser;
    next.rounds.push({
      name: 'Final',
      matches: [
        {
          id: `r${next.rounds.length + 1}_final`,
          p1: winners[0],
          p2: winners[1],
          bye: false,
          winner: null,
          loser: null,
        },
      ],
    });
  } else {
    // Build next knockout round (random bye if odd)
    next.rounds.push(buildRound(winners, next.rounds.length + 1, rng));
  }

  return { ...next, history };
}

export function undoKnockoutMove(state) {
  if (!state || !Array.isArray(state.history) || state.history.length === 0) return state;
  const hist = state.history.slice();
  const prev = hist.pop();
  return { ...prev, history: hist };
}

/* ==================== 2. BALLOON ADDI STOPWATCH ENGINE ==================== */

export function createStopwatchState(maxSec = 90) {
  return {
    maxSec,
    activeTurn: null, // { userId, running, startedAtMs }
    entries: [], // { userId, status: 'burst' | 'timeout', timeMs: number | null, recordedAtMs }
  };
}

export function startBalloonTurn(state, userId, nowMs = Date.now()) {
  const base = state || createStopwatchState(90);
  if (!userId) return base;
  return {
    ...base,
    activeTurn: {
      userId,
      running: true,
      startedAtMs: nowMs,
    },
  };
}

export function stopBalloonTurn(state, nowMs = Date.now()) {
  if (!state?.activeTurn?.running) return state;
  const elapsedMs = Math.max(0, Math.round(nowMs - state.activeTurn.startedAtMs));
  const maxMs = (state.maxSec || 90) * 1000;
  const burst = elapsedMs <= maxMs;
  const entry = {
    userId: state.activeTurn.userId,
    status: burst ? 'burst' : 'timeout',
    timeMs: burst ? elapsedMs : null,
    recordedAtMs: nowMs,
  };
  const filtered = (state.entries || []).filter((e) => e.userId !== entry.userId);
  return {
    ...state,
    activeTurn: null,
    entries: [...filtered, entry],
  };
}

export function timeoutBalloonTurn(state, nowMs = Date.now()) {
  if (!state?.activeTurn) return state;
  const entry = {
    userId: state.activeTurn.userId,
    status: 'timeout',
    timeMs: null,
    recordedAtMs: nowMs,
  };
  const filtered = (state.entries || []).filter((e) => e.userId !== entry.userId);
  return {
    ...state,
    activeTurn: null,
    entries: [...filtered, entry],
  };
}

export function cancelBalloonTurn(state) {
  if (!state) return state;
  return { ...state, activeTurn: null };
}

export function deleteBalloonEntry(state, userId) {
  if (!state) return state;
  return {
    ...state,
    entries: (state.entries || []).filter((e) => e.userId !== userId),
  };
}

export function rankBalloonEntries(state) {
  const entries = (state && state.entries) || [];
  const valid = entries
    .filter((e) => e.status === 'burst' && typeof e.timeMs === 'number')
    .sort((a, b) => a.timeMs - b.timeMs);

  const ranked = valid.map((e, idx) => {
    const prev = idx > 0 ? valid[idx - 1] : null;
    const next = idx < valid.length - 1 ? valid[idx + 1] : null;
    const tied = (prev && prev.timeMs === e.timeMs) || (next && next.timeMs === e.timeMs);
    return {
      ...e,
      rank: prev && prev.timeMs === e.timeMs ? -1 : idx + 1,
      tied: Boolean(tied),
    };
  });
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i].rank === -1) ranked[i].rank = ranked[i - 1].rank;
  }

  const dnf = entries.filter((e) => e.status !== 'burst');
  return {
    ranked,
    dnf,
    places: {
      first: ranked[0]?.userId || null,
      second: ranked[1]?.userId || null,
      third: ranked[2]?.userId || null,
    },
    hasTieInTop3: ranked.slice(0, 3).some((r) => r.tied),
  };
}

export function formatStopwatchMs(ms) {
  if (typeof ms !== 'number' || !isFinite(ms)) return '—';
  const sec = Math.max(0, ms) / 1000;
  return `${sec.toFixed(2)}s`;
}

/* ==================== 3. MEMORY GAME ENGINE (26 CARDS / 13 PAIRS) ==================== */

export function createShuffledMemoryBoard(signs = DEFAULT_MEMORY_SIGNS, rng = Math.random) {
  const useSigns = Array.isArray(signs) && signs.length === 13 ? signs : DEFAULT_MEMORY_SIGNS;
  const deck = [];
  useSigns.forEach((s) => {
    deck.push(s.id, s.id);
  });
  const mixed = shuffle(deck, rng);
  return mixed.map((signId, idx) => ({
    index: idx, // 0..25 (displayed as 1..26)
    signId,
    flipped: false,
    matched: false,
    matchedBy: null,
  }));
}

export function createMemoryState(playerIds, numGroups = 3, signs = DEFAULT_MEMORY_SIGNS, rng = Math.random) {
  const unique = Array.from(new Set((playerIds || []).filter(Boolean)));
  if (unique.length < 3) {
    throw new Error('Select at least 3 players for the Memory game.');
  }
  const actualGroups = Math.max(1, Math.min(numGroups === 4 ? 4 : 3, unique.length));
  const rawGroups = splitIntoEvenGroups(unique, actualGroups, rng);
  const groups = rawGroups.map((players, idx) => ({
    id: `grp_${idx + 1}`,
    name: `Group ${idx + 1}`,
    players,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    turnIndex: 0,
    board: createShuffledMemoryBoard(signs, rng),
    flippedIndices: [],
    pendingMismatch: false,
    lastMatch: null,
    done: false,
  }));
  return {
    phase: 'groups', // 'groups' | 'final' | 'done'
    signs: Array.isArray(signs) && signs.length === 13 ? signs : DEFAULT_MEMORY_SIGNS,
    groups,
    activeGroupId: groups[0].id,
    finalGroup: null,
    places: { first: null, second: null, third: null },
  };
}

function getActiveMemoryBoard(state) {
  if (!state) return null;
  if (state.phase === 'final' || state.phase === 'done') return state.finalGroup;
  return state.groups.find((g) => g.id === state.activeGroupId) || state.groups[0] || null;
}

function replaceActiveMemoryBoard(state, nextBoard) {
  if (state.phase === 'final' || state.phase === 'done') {
    return { ...state, finalGroup: nextBoard };
  }
  return {
    ...state,
    groups: state.groups.map((g) => (g.id === nextBoard.id ? nextBoard : g)),
  };
}

export function resolveMemoryMismatch(state) {
  const grp = getActiveMemoryBoard(state);
  if (!grp || !grp.pendingMismatch) return state;
  const board = grp.board.map((c) => (c.matched ? c : { ...c, flipped: false }));
  const nextTurn = (grp.turnIndex + 1) % Math.max(1, grp.players.length);
  return replaceActiveMemoryBoard(state, {
    ...grp,
    board,
    flippedIndices: [],
    pendingMismatch: false,
    lastMatch: null,
    turnIndex: nextTurn,
  });
}

export function flipMemoryCard(state, cardIndex) {
  const base = state?.phase && getActiveMemoryBoard(state)?.pendingMismatch
    ? resolveMemoryMismatch(state)
    : state;
  const grp = getActiveMemoryBoard(base);
  if (!grp || grp.done) return base;
  const card = grp.board[cardIndex];
  if (!card || card.matched || card.flipped) return base;
  if (grp.flippedIndices.length >= 2) return base;

  const board = grp.board.map((c, idx) => (idx === cardIndex ? { ...c, flipped: true } : c));
  const flipped = [...grp.flippedIndices, cardIndex];

  if (flipped.length < 2) {
    return replaceActiveMemoryBoard(base, {
      ...grp,
      board,
      flippedIndices: flipped,
      pendingMismatch: false,
      lastMatch: null,
    });
  }

  // Two cards flipped -> check match!
  const [i1, i2] = flipped;
  const c1 = board[i1];
  const c2 = board[i2];
  const currentPlayer = grp.players[grp.turnIndex];

  if (c1.signId === c2.signId) {
    // Match! +2 points, remove pair, SAME player goes again!
    const nextBoard = board.map((c, idx) =>
      idx === i1 || idx === i2
        ? { ...c, flipped: true, matched: true, matchedBy: currentPlayer }
        : c
    );
    const nextScores = {
      ...grp.scores,
      [currentPlayer]: (grp.scores[currentPlayer] || 0) + 2,
    };
    const allDone = nextBoard.every((c) => c.matched);
    const updatedGrp = {
      ...grp,
      board: nextBoard,
      scores: nextScores,
      flippedIndices: [],
      pendingMismatch: false,
      lastMatch: { signId: c1.signId, playerId: currentPlayer },
      done: allDone,
    };
    let nextState = replaceActiveMemoryBoard(base, updatedGrp);
    if (allDone && nextState.phase === 'final') {
      const ranked = getMemoryGroupStandings(updatedGrp);
      nextState = {
        ...nextState,
        phase: 'done',
        places: {
          first: ranked[0]?.userId || null,
          second: ranked[1]?.userId || null,
          third: ranked[2]?.userId || null,
        },
      };
    }
    return nextState;
  }

  // Miss! Leave both visible until host taps Flip Back (or next card auto-resolves).
  return replaceActiveMemoryBoard(base, {
    ...grp,
    board,
    flippedIndices: flipped,
    pendingMismatch: true,
    lastMatch: null,
  });
}

export function nextMemoryTurn(state) {
  const grp = getActiveMemoryBoard(state);
  if (!grp) return state;
  const board = grp.board.map((c) => (c.matched ? c : { ...c, flipped: false }));
  return replaceActiveMemoryBoard(state, {
    ...grp,
    board,
    flippedIndices: [],
    pendingMismatch: false,
    lastMatch: null,
    turnIndex: (grp.turnIndex + 1) % Math.max(1, grp.players.length),
  });
}

export function switchMemoryGroup(state, groupId) {
  if (!state) return state;
  if (groupId === 'final' && state.finalGroup) {
    return { ...state, phase: 'final' };
  }
  if (state.groups.some((g) => g.id === groupId)) {
    return { ...state, phase: 'groups', activeGroupId: groupId };
  }
  return state;
}

export function reshuffleCurrentMemoryBoard(state, rng = Math.random) {
  const grp = getActiveMemoryBoard(state);
  if (!grp) return state;
  return replaceActiveMemoryBoard(state, {
    ...grp,
    board: createShuffledMemoryBoard(state.signs, rng),
    flippedIndices: [],
    pendingMismatch: false,
    lastMatch: null,
    done: false,
  });
}

export function getMemoryGroupStandings(grp) {
  if (!grp) return [];
  const rows = (grp.players || []).map((uid) => ({
    userId: uid,
    points: grp.scores?.[uid] || 0,
  }));
  rows.sort((a, b) => b.points - a.points);
  for (let i = 0; i < rows.length; i++) {
    rows[i].rank = i > 0 && rows[i].points === rows[i - 1].points ? rows[i - 1].rank : i + 1;
    const prevTie = i > 0 && rows[i].points === rows[i - 1].points;
    const nextTie = i < rows.length - 1 && rows[i].points === rows[i + 1].points;
    rows[i].tied = prevTie || nextTie;
  }
  return rows;
}

export function getMemorySuggestedFinalists(state) {
  if (!state?.groups?.length) return [];
  const picks = [];
  state.groups.forEach((g) => {
    const standings = getMemoryGroupStandings(g);
    standings.slice(0, 2).forEach((s) => picks.push(s.userId));
  });
  return Array.from(new Set(picks));
}

export function startMemoryFinal(state, customFinalistIds = null, rng = Math.random) {
  if (!state) return state;
  const qualifiers =
    Array.isArray(customFinalistIds) && customFinalistIds.length >= 2
      ? Array.from(new Set(customFinalistIds))
      : getMemorySuggestedFinalists(state);
  if (qualifiers.length < 2) {
    throw new Error('Need at least 2 finalists to start the Memory Final.');
  }
  return {
    ...state,
    phase: 'final',
    finalGroup: {
      id: 'final',
      name: 'Final',
      players: qualifiers,
      scores: Object.fromEntries(qualifiers.map((p) => [p, 0])),
      turnIndex: 0,
      board: createShuffledMemoryBoard(state.signs, rng),
      flippedIndices: [],
      pendingMismatch: false,
      lastMatch: null,
      done: false,
    },
    places: { first: null, second: null, third: null },
  };
}

/* ==================== 4. GAMING COUCH GROUPS-OF-8 ENGINE ==================== */

export function createGroups8State(playerIds, rng = Math.random) {
  const unique = Array.from(new Set((playerIds || []).filter(Boolean)));
  if (unique.length < 2) {
    throw new Error('Select at least 2 players.');
  }
  if (unique.length <= 8) {
    return {
      phase: 'final',
      groups: [
        { id: 'grp_final', name: 'Final (all players)', players: shuffle(unique, rng), qualifiers: [] },
      ],
      finalists: shuffle(unique, rng),
      places: { first: null, second: null, third: null },
    };
  }
  const numGroups = Math.ceil(unique.length / 8);
  const raw = splitIntoEvenGroups(unique, numGroups, rng);
  return {
    phase: 'groups',
    groups: raw.map((players, idx) => ({
      id: `grp_${idx + 1}`,
      name: `Group ${idx + 1}`,
      players,
      qualifiers: [],
    })),
    finalists: [],
    places: { first: null, second: null, third: null },
  };
}

export function toggleGroup8Qualifier(state, groupId, userId) {
  if (!state) return state;
  return {
    ...state,
    groups: state.groups.map((g) => {
      if (g.id !== groupId) return g;
      const has = g.qualifiers.includes(userId);
      const next = has ? g.qualifiers.filter((x) => x !== userId) : [...g.qualifiers, userId];
      return { ...g, qualifiers: next };
    }),
  };
}

export function startGroups8Final(state) {
  if (!state) return state;
  const finalists = Array.from(new Set(state.groups.flatMap((g) => g.qualifiers || [])));
  if (finalists.length < 2) {
    throw new Error('Pick qualifiers (top 2 per group) before starting the Final.');
  }
  return { ...state, phase: 'final', finalists };
}

/* ==================== 5. BLINDFOLD PHOTO GAME ENGINE ==================== */

export function createBlindfoldPhotoState(playerIds, rng = Math.random) {
  const unique = Array.from(new Set((playerIds || []).filter(Boolean)));
  if (unique.length < 3) {
    throw new Error('Select at least 3 players for Blindfold photo game.');
  }
  const firstIdx = Math.floor(rng() * unique.length);
  const firstPhotographer = unique[firstIdx];
  const inHall = unique.filter((id) => id !== firstPhotographer);
  return {
    phase: 'playing', // 'playing' | 'done'
    round: 1,
    allPlayers: unique,
    firstPhotographer,
    firstPhotographerJoined: false,
    currentPhotographer: firstPhotographer,
    inHall,
    eliminations: [], // ordered earliest -> latest: { userId, round, groupSize }
    places: { first: null, second: null, third: null },
    lastMessage: '',
    history: [],
  };
}

function cloneBlindfoldSnapshot(s) {
  return {
    phase: s.phase,
    round: s.round,
    allPlayers: s.allPlayers.slice(),
    firstPhotographer: s.firstPhotographer,
    firstPhotographerJoined: s.firstPhotographerJoined,
    currentPhotographer: s.currentPhotographer,
    inHall: s.inHall.slice(),
    eliminations: s.eliminations.map((e) => ({ ...e })),
    places: { ...s.places },
    lastMessage: s.lastMessage,
  };
}

export function computeBlindfoldPlaces(state) {
  if (!state) return { first: null, second: null, third: null };
  // Last standing is 1st; most recently eliminated is 2nd; one before is 3rd.
  const survivors = state.inHall || [];
  const elimOrder = (state.eliminations || []).map((e) => e.userId).reverse();
  const ordered = [...survivors, ...elimOrder];
  return {
    first: ordered[0] || null,
    second: ordered[1] || null,
    third: ordered[2] || null,
  };
}

export function resolveBlindfoldRound(state, caughtIds = [], rng = Math.random) {
  if (!state || state.phase === 'done') return state;
  const history = [...(state.history || []), cloneBlindfoldSnapshot(state)].slice(-25);
  const next = cloneBlindfoldSnapshot(state);

  const validCaught = Array.from(
    new Set((caughtIds || []).filter((id) => next.inHall.includes(id)))
  );

  if (validCaught.length === 0) {
    next.lastMessage = 'Nobody caught! Repeat this round with the same photographer.';
    return { ...next, history };
  }

  // Eliminate all caught players in this round
  next.inHall = next.inHall.filter((id) => !validCaught.includes(id));
  validCaught.forEach((uid) => {
    next.eliminations.push({
      userId: uid,
      round: next.round,
      simultaneous: validCaught.length > 1,
    });
  });

  // After the first round where someone is caught, the first photographer joins the hall!
  if (!next.firstPhotographerJoined && next.firstPhotographer) {
    next.firstPhotographerJoined = true;
    if (
      !next.inHall.includes(next.firstPhotographer) &&
      !next.eliminations.some((e) => e.userId === next.firstPhotographer)
    ) {
      next.inHall.push(next.firstPhotographer);
    }
  }

  // Check end condition (1 or 0 players left)
  if (next.inHall.length <= 1) {
    next.phase = 'done';
    next.places = computeBlindfoldPlaces(next);
    next.lastMessage =
      next.inHall.length === 1
        ? 'Winner decided! Last player standing.'
        : 'All remaining players caught at once — confirm tie-break before saving.';
    return { ...next, history };
  }

  // Next photographer picked at random from those caught in this round!
  const pickIdx = Math.floor(rng() * validCaught.length);
  next.currentPhotographer = validCaught[pickIdx];
  next.round += 1;
  next.lastMessage =
    validCaught.length === 1
      ? 'Player caught! They are the next photographer.'
      : `${validCaught.length} caught at once — picked next photographer at random!`;

  return { ...next, history };
}

export function undoBlindfoldRound(state) {
  if (!state || !Array.isArray(state.history) || state.history.length === 0) return state;
  const hist = state.history.slice();
  const prev = hist.pop();
  return { ...prev, history: hist };
}
