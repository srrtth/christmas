/**
 * Constrained Secret Santa derangement solver.
 *
 * Guarantees:
 * 1. Bijection: every participant gives exactly once and receives exactly once.
 * 2. No self-assignment (`u.id !== target.id`).
 * 3. Respects all directional and bidirectional `config.exclusions`.
 * 4. No 2-person mutual loops (`A -> B` and `B -> A`) when N >= 4.
 *
 * Strategy:
 * 1. Up to 1,000 randomized Fisher-Yates shuffles (O(N) each, <10ms for N=20).
 * 2. Deterministic backtracking DFS with MRV (Minimum Remaining Values) heuristic
 *    and randomized candidate ordering for tight exclusion graphs.
 * 3. Explicit diagnostic error identifying over-constrained users if unsolvable.
 */

var Derangement = (function () {
  var MAX_RANDOM_ATTEMPTS = 1000;

  /**
   * Builds a lookup map of forbidden directed edges (`fromId -> { toId: true }`).
   *
   * @param {Array<{id: string, name: string}>} users
   * @param {Array<{a: string, b: string, bidirectional?: boolean}>} exclusions
   * @return {Object<string, Object<string, boolean>>}
   */
  function buildForbiddenMap(users, exclusions) {
    var userSet = {};
    var forbidden = {};
    for (var i = 0; i < users.length; i++) {
      var id = users[i].id;
      userSet[id] = true;
      forbidden[id] = {};
      forbidden[id][id] = true;
    }

    var list = Array.isArray(exclusions) ? exclusions : [];
    for (var j = 0; j < list.length; j++) {
      var ex = list[j];
      if (!ex || !userSet[ex.a] || !userSet[ex.b]) {
        continue;
      }
      forbidden[ex.a][ex.b] = true;
      if (ex.bidirectional !== false) {
        forbidden[ex.b][ex.a] = true;
      }
    }
    return forbidden;
  }

  /**
   * Returns a shallow copy shuffled via Fisher-Yates.
   *
   * @param {Array<*>} items
   * @return {Array<*>}
   */
  function shuffleCopy(items) {
    var arr = items.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /**
   * Verifies every Secret Santa invariant on a candidate assignment map.
   *
   * @param {Array<string>} ids
   * @param {Object<string, string>} assignment
   * @param {Object<string, Object<string, boolean>>} forbidden
   * @return {boolean}
   */
  function isValidAssignment(ids, assignment, forbidden) {
    var n = ids.length;
    var received = {};
    for (var i = 0; i < n; i++) {
      var giver = ids[i];
      var receiver = assignment[giver];
      if (!receiver || !forbidden[giver]) {
        return false;
      }
      if (forbidden[giver][receiver]) {
        return false;
      }
      if (received[receiver]) {
        return false;
      }
      received[receiver] = true;
      if (n >= 4 && assignment[receiver] === giver) {
        return false;
      }
    }
    return Object.keys(received).length === n;
  }

  /**
   * Computes diagnostic list of over-constrained users (zero valid targets or givers).
   *
   * @param {Array<{id: string, name: string}>} users
   * @param {Object<string, Object<string, boolean>>} forbidden
   * @return {Array<{id: string, name: string, reason: string}>}
   */
  function diagnoseConstraints(users, forbidden) {
    var issues = [];
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      var outCount = 0;
      var inCount = 0;
      for (var j = 0; j < users.length; j++) {
        var other = users[j];
        if (!forbidden[u.id][other.id]) {
          outCount++;
        }
        if (!forbidden[other.id][u.id]) {
          inCount++;
        }
      }
      if (outCount === 0 || inCount === 0) {
        issues.push({
          id: u.id,
          name: u.name,
          reason:
            outCount === 0
              ? 'No valid recipients left after exclusions.'
              : 'No valid Santas left after exclusions.',
        });
      }
    }
    if (issues.length === 0) {
      // Identify the most tightly constrained users (highest blocked degree).
      var ranked = users
        .map(function (u) {
          var blocked = 0;
          for (var j = 0; j < users.length; j++) {
            if (users[j].id !== u.id && forbidden[u.id][users[j].id]) {
              blocked++;
            }
          }
          return { id: u.id, name: u.name, blocked: blocked };
        })
        .sort(function (a, b) {
          return b.blocked - a.blocked;
        });
      if (ranked.length > 0 && ranked[0].blocked > 0) {
        issues.push({
          id: ranked[0].id,
          name: ranked[0].name,
          reason: 'Exclusion graph creates a deadlock with ' + ranked[0].blocked + ' blocked links.',
        });
      }
    }
    return issues;
  }

  /**
   * Backtracking DFS solver with Minimum Remaining Values (MRV) heuristic.
   *
   * @param {Array<string>} ids
   * @param {Object<string, Object<string, boolean>>} forbidden
   * @param {Object<string, string>} assignment
   * @param {Object<string, boolean>} usedReceivers
   * @param {number} assignedCount
   * @return {boolean}
   */
  function backtrack(ids, forbidden, assignment, usedReceivers, assignedCount) {
    var n = ids.length;
    if (assignedCount === n) {
      return true;
    }

    var bestGiver = null;
    var bestCandidates = null;

    for (var i = 0; i < n; i++) {
      var giver = ids[i];
      if (assignment[giver]) {
        continue;
      }
      var candidates = [];
      for (var j = 0; j < n; j++) {
        var receiver = ids[j];
        if (usedReceivers[receiver]) {
          continue;
        }
        if (forbidden[giver][receiver]) {
          continue;
        }
        if (n >= 4 && assignment[receiver] === giver) {
          continue;
        }
        candidates.push(receiver);
      }

      // Forward-checking failure: dead end reached.
      if (candidates.length === 0) {
        return false;
      }
      if (!bestCandidates || candidates.length < bestCandidates.length) {
        bestGiver = giver;
        bestCandidates = candidates;
        if (candidates.length === 1) {
          break;
        }
      }
    }

    var ordered = shuffleCopy(bestCandidates);
    for (var k = 0; k < ordered.length; k++) {
      var target = ordered[k];
      assignment[bestGiver] = target;
      usedReceivers[target] = true;
      if (backtrack(ids, forbidden, assignment, usedReceivers, assignedCount + 1)) {
        return true;
      }
      delete assignment[bestGiver];
      delete usedReceivers[target];
    }
    return false;
  }

  /**
   * Solves for a valid constrained Secret Santa assignment.
   *
   * @param {Array<{id: string, name: string}>} users
   * @param {Array<{a: string, b: string, bidirectional?: boolean}>} exclusions
   * @return {{ ok: boolean, assignment?: Object<string, string>, strategy?: string, code?: string, error?: string, constrainedUsers?: Array<Object> }}
   */
  function solve(users, exclusions) {
    if (!Array.isArray(users) || users.length < 2) {
      return {
        ok: false,
        code: 'INSUFFICIENT_PARTICIPANTS',
        error: 'Need at least 2 participants to run Secret Santa shuffle.',
        constrainedUsers: [],
      };
    }

    var ids = users.map(function (u) {
      return u.id;
    });
    var forbidden = buildForbiddenMap(users, exclusions);

    // Quick feasibility check before searching.
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      var outValid = 0;
      var inValid = 0;
      for (var j = 0; j < users.length; j++) {
        if (!forbidden[u.id][users[j].id]) {
          outValid++;
        }
        if (!forbidden[users[j].id][u.id]) {
          inValid++;
        }
      }
      if (outValid === 0 || inValid === 0) {
        return {
          ok: false,
          code: 'UNSOLVABLE_CONSTRAINTS',
          error: 'Matching impossible: ' + u.name + ' has no valid match under current exclusions.',
          constrainedUsers: diagnoseConstraints(users, forbidden),
        };
      }
    }

    // Phase 1: Randomized Fisher-Yates sampling (O(N) per attempt).
    for (var attempt = 0; attempt < MAX_RANDOM_ATTEMPTS; attempt++) {
      var receivers = shuffleCopy(ids);
      var candidate = {};
      var valid = true;
      for (var idx = 0; idx < ids.length; idx++) {
        var giver = ids[idx];
        var receiver = receivers[idx];
        if (forbidden[giver][receiver]) {
          valid = false;
          break;
        }
        candidate[giver] = receiver;
      }
      if (valid && isValidAssignment(ids, candidate, forbidden)) {
        return { ok: true, assignment: candidate, strategy: 'fisher_yates' };
      }
    }

    // Phase 2: Deterministic backtracking DFS with MRV + randomized candidate order.
    var dfsAssignment = {};
    var usedReceivers = {};
    if (backtrack(ids, forbidden, dfsAssignment, usedReceivers, 0)) {
      if (isValidAssignment(ids, dfsAssignment, forbidden)) {
        return { ok: true, assignment: dfsAssignment, strategy: 'backtracking_mrv' };
      }
    }

    var issues = diagnoseConstraints(users, forbidden);
    var detail = issues.length > 0 ? ' Check ' + issues[0].name + '.' : '';
    return {
      ok: false,
      code: 'UNSOLVABLE_CONSTRAINTS',
      error: 'No valid Secret Santa assignment exists with the current exclusions.' + detail,
      constrainedUsers: issues,
    };
  }

  return {
    solve: solve,
    buildForbiddenMap: buildForbiddenMap,
    isValidAssignment: isValidAssignment,
  };
})();
