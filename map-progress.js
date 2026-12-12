// The bank, not a navigation selection, owns question identities and scoring.
// Use the same store in the classic browser script and the offline tests.
globalThis.createMapProgressStore = function createMapProgressStore({
  questions, bankVersion, storage, locks, shuffle,
}) {
  const legacyKey = "mapkaiMapChallengeV1";
  const prefix = "mapkaiMapChallenge:v2:";
  const key = prefix + bankVersion;
  // The prefix names the save schema, not the content version. Keep every
  // supported bank in the clear/listen set even when resuming an older one.
  const keys = [...new Set([
    legacyKey, prefix + "v1", prefix + "v2-2026-10-03", prefix + "v3-2026-12-12", key,
  ])];
  const bank = new Map(questions.map((q) => {
    // v1's optionOrder contains the original option identities after shuffling.
    const optionIds = q.optionIds || q.optionOrder.map((i) => q.id + "-o" + i);
    const answerOptionId = q.answerOptionId || optionIds[q.en.options.indexOf(q.en.answer)];
    return [q.id, { ...q, optionIds, answerOptionId }];
  }));
  const codes = [...new Set(questions.map(q => q.subject))];
  const ids = [...bank.keys()];
  const own = (obj, id) => Object.prototype.hasOwnProperty.call(obj, id);
  const parse = raw => {
    try { return JSON.parse(raw); } catch { return null; }
  };
  let round = null;
  let lastRead = null;
  let dirty = false;
  let damaged = false;
  let clearFailed = false;
  let cleared = false;

  function newRound() {
    return {
      schemaVersion: 2, bankVersion,
      roundId: globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2),
      firstAttempts: {}, order: shuffle(ids.slice()), phase: "question", currentQuestionId: null,
    };
  }

  function importLegacy(raw) {
    const saved = parse(raw);
    const history = Array.isArray(saved?.history) ? saved.history : [];
    const attempts = {};
    let issue = !Array.isArray(saved?.history);
    for (const entry of history) {
      const q = bank.get(entry?.questionId);
      if (!q || typeof entry.correct !== "boolean" || typeof entry.selectedOption !== "string") {
        issue = true;
        continue;
      }
      const index = Math.max(q.zh.options.indexOf(entry.selectedOption), q.en.options.indexOf(entry.selectedOption));
      if (index < 0 || (q.optionIds[index] === q.answerOptionId) !== entry.correct) {
        issue = true;
        continue;
      }
      if (!own(attempts, q.id)) attempts[q.id] = q.optionIds[index];
    }
    const summary = {};
    for (const code of codes) {
      const bucket = saved?.subjects?.[code];
      if (!Array.isArray(bucket?.answered) || !bucket.answered.some(id => !own(attempts, id))) continue;
      const count = bucket.answered.length;
      const correct = bucket.correct;
      if (Number.isSafeInteger(correct) && correct >= 0 && correct <= count) {
        summary[code] = { answered: count, correct };
      }
      issue = true;
    }
    return { attempts, issue, summary };
  }

  function mergeLegacy(raw) {
    if (raw === null || bankVersion !== "v1") return;
    const { attempts, issue, summary } = importLegacy(raw);
    const entries = Object.entries(attempts);
    const migration = round.migration;
    // A rollback may append answers to the old file. Only extend a matching
    // history in its original round. Neither resets nor conflicts replace it.
    if (migration && (!migration.originalRound ||
        migration.entries.some(([id, choice], i) => entries[i]?.[0] !== id || entries[i]?.[1] !== choice))) {
      if (JSON.stringify(migration.entries) !== JSON.stringify(entries)) round.legacyIssue = true;
      return;
    }
    for (const [id, choice] of entries.slice(migration?.entries.length || 0)) {
      if (!own(round.firstAttempts, id)) round.firstAttempts[id] = choice;
      else if (round.firstAttempts[id] !== choice) round.legacyIssue = true;
    }
    round.migration = { originalRound: true, entries };
    round.legacySummary = summary;
    round.legacyIssue = Boolean(round.legacyIssue || issue);
  }

  function validRound(saved) {
    return saved?.schemaVersion === 2 && saved.bankVersion === bankVersion &&
      typeof saved.roundId === "string" && saved.roundId.length > 0 &&
      Array.isArray(saved.order) && saved.order.length === ids.length &&
      new Set(saved.order).size === ids.length && saved.order.every(id => bank.has(id)) &&
      saved.firstAttempts && !Array.isArray(saved.firstAttempts) && typeof saved.firstAttempts === "object" &&
      Object.entries(saved.firstAttempts).every(([id, choice]) => bank.get(id)?.optionIds.includes(choice)) &&
      (!saved.migration || (Array.isArray(saved.migration.entries) && saved.migration.entries.every(
        pair => Array.isArray(pair) && bank.get(pair[0])?.optionIds.includes(pair[1])
      )));
  }

  function position() {
    const { order, firstAttempts, currentQuestionId } = round;
    const next = order.find(id => !own(firstAttempts, id));
    if (!next) {
      round.phase = "complete";
      if (!bank.has(currentQuestionId)) round.currentQuestionId = Object.keys(firstAttempts).at(-1);
    } else if (round.phase !== "feedback" || !own(firstAttempts, currentQuestionId)) {
      round.phase = "question";
      round.currentQuestionId = next;
    }
  }

  function apply(action) {
    if (action.bankVersion !== bankVersion || action.roundId !== round.roundId ||
        action.questionId !== round.currentQuestionId || action.phase !== round.phase) return;
    const id = action.questionId;
    if (action.type === "restart") {
      const previous = round;
      round = newRound();
      if (bankVersion === "v1") {
        round.migration = { originalRound: false, entries: previous.migration?.entries || [] };
      }
    } else if (action.type === "answer" && round.phase === "question" && !own(round.firstAttempts, id) &&
               bank.get(id).optionIds.includes(action.optionId)) {
      round.firstAttempts[id] = action.optionId;
      round.phase = "feedback";
    } else if (action.type === "next" && round.phase === "feedback") {
      round.phase = "question";
    }
    position();
  }

  function snapshot() {
    const { firstAttempts, phase, currentQuestionId, roundId } = round;
    const question = bank.get(currentQuestionId);
    const subjects = Object.fromEntries(codes.map(code => [code, { answered: [], correct: 0 }]));
    let correct = 0;
    for (const [id, optionId] of Object.entries(firstAttempts)) {
      const q = bank.get(id);
      subjects[q.subject].answered.push(id);
      if (optionId === q.answerOptionId) {
        subjects[q.subject].correct++;
        correct++;
      }
    }
    const answered = Object.keys(firstAttempts).length;
    return {
      token: { bankVersion, roundId, questionId: currentQuestionId, phase },
      question, subjects, correct, answered, remaining: ids.length - answered,
      reviewQuestions: round.order.filter(id => own(firstAttempts, id)).map(id => bank.get(id)),
      complete: phase === "complete", ordinal: answered + Number(phase === "question"),
      selectedIndex: question.optionIds.indexOf(firstAttempts[currentQuestionId]),
      legacyIssue: Boolean(round.legacyIssue || damaged), legacySummary: round.legacySummary || {},
      persistent: !dirty, clearFailed,
    };
  }

  function transact(action, locked) {
    if (action.type === "clear" && locked) {
      clearFailed = false;
      for (const item of keys) {
        try {
          if (!storage.removeItem(item) || storage.getPersistedItem(item) !== null) clearFailed = true;
        } catch { clearFailed = true; }
        // If removing the old key failed, leave the migration marker in place.
        if (clearFailed) break;
      }
      if (!clearFailed) {
        cleared = true;
        round = null;
        lastRead = null;
        dirty = false;
      }
    } else if (action.type === "clear") clearFailed = true;

    let raw;
    let legacy;
    try {
      raw = storage.getPersistedItem(key);
      legacy = bankVersion === "v1" ? storage.getPersistedItem(legacyKey) : null;
    } catch { locked = false; }

    if (raw !== undefined && legacy !== undefined) {
      // Pending writes may be retried only against the exact same base. A
      // newer tab's committed state (especially a new round) takes priority.
      // A clear in this or another tab must not immediately recreate an
      // empty save on a storage event or on a delayed pre-clear click.
      if (raw !== null || legacy !== null) cleared = false;
      else if (lastRead !== null) cleared = true;
      if (!round || raw !== lastRead) {
        const saved = parse(raw);
        damaged = raw !== null && !validRound(saved);
        round = raw === null || damaged ? newRound() : saved;
        lastRead = raw;
        storage.forgetFallback(key);
      }
      mergeLegacy(legacy);
    }
    if (!round) round = newRound();
    position();
    apply(action);
    if (cleared && !Object.keys(round.firstAttempts).length) {
      dirty = !locked;
      return snapshot();
    }
    const encoded = JSON.stringify(round);
    dirty = !locked || damaged || encoded !== raw;
    if (dirty && locked && !damaged && !clearFailed) {
      try {
        if (storage.setItem(key, encoded) && storage.getPersistedItem(key) === encoded) {
          lastRead = encoded;
          dirty = false;
        }
      } catch { /* Preserve both the last verified file and this page's progress. */ }
    }
    return snapshot();
  }

  async function dispatch(action = {}) {
    // localStorage alone cannot make read/modify/write atomic across tabs.
    // If a browser cannot provide the lock, keep changes on this page only.
    if (locks?.request) {
      let acquired = false;
      try {
        return await locks.request("mapkai-map-progress", () => {
          acquired = true;
          return transact(action, true);
        });
      } catch (error) {
        if (acquired) throw error;
      }
    }
    return transact(action, false);
  }
  return { key, keys, dispatch };
};
