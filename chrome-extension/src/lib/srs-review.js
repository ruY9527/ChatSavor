// ChatSavor v6.0.0 — Local Spaced Repetition Review Helper (SRS).
// 100% offline lightweight scheduling for highlights and Anki flashcards.
// Ratings: 'hard' (生疏), 'good' (熟悉), 'easy' (掌握).
(function (root) {
  'use strict';

  var DAY_MS = 86400000;
  var RATING_LABELS = {
    hard: { zh: '生疏', en: 'Hard' },
    good: { zh: '熟悉', en: 'Good' },
    easy: { zh: '掌握', en: 'Mastered' }
  };

  function normalizeState(prev) {
    var s = prev && typeof prev === 'object' ? prev : {};
    return {
      reps: Math.max(0, Number(s.reps) || 0),
      intervalDays: Math.max(0, Number(s.intervalDays) || 0),
      ease: Math.min(3.0, Math.max(1.3, Number(s.ease) || 2.5)),
      dueAt: Number(s.dueAt) || 0,
      lastRating: RATING_LABELS[s.lastRating] ? s.lastRating : ''
    };
  }

  function rateCard(prevState, rating, nowMs) {
    var now = Number(nowMs) || Date.now();
    var r = RATING_LABELS[rating] ? rating : 'good';
    var state = normalizeState(prevState);
    var nextReps = state.reps;
    var nextInterval = state.intervalDays;
    var nextEase = state.ease;

    if (r === 'hard') {
      nextReps = 0;
      nextInterval = 1;
      nextEase = Math.max(1.3, Number((nextEase - 0.2).toFixed(2)));
    } else if (r === 'good') {
      nextReps = state.reps + 1;
      nextInterval = state.reps === 0 ? 1 : (state.reps === 1 ? 3 : Math.max(4, Math.round(state.intervalDays * nextEase)));
    } else {
      nextReps = state.reps + 1;
      nextEase = Math.min(3.0, Number((nextEase + 0.15).toFixed(2)));
      nextInterval = state.reps === 0 ? 4 : Math.max(7, Math.round(state.intervalDays * nextEase * 1.3));
    }

    return {
      reps: nextReps,
      intervalDays: nextInterval,
      ease: nextEase,
      dueAt: now + nextInterval * DAY_MS,
      lastRating: r,
      lastReviewedAt: now
    };
  }

  function isDue(card, nowMs) {
    var now = Number(nowMs) || Date.now();
    var dueAt = card && card.srs ? Number(card.srs.dueAt || 0) : Number(card && card.dueAt || 0);
    return !dueAt || dueAt <= now;
  }

  function sortDueQueue(cards, nowMs) {
    var list = Array.isArray(cards) ? cards.slice() : [];
    var now = Number(nowMs) || Date.now();
    return list.sort(function (a, b) {
      var aDue = isDue(a, now) ? 0 : 1;
      var bDue = isDue(b, now) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      var aAt = a && a.srs ? Number(a.srs.dueAt || 0) : 0;
      var bAt = b && b.srs ? Number(b.srs.dueAt || 0) : 0;
      return aAt - bAt;
    });
  }

  function getStats(cards, nowMs) {
    var list = Array.isArray(cards) ? cards : [];
    var now = Number(nowMs) || Date.now();
    var due = 0;
    var mastered = 0;
    var learning = 0;
    list.forEach(function (card) {
      if (isDue(card, now)) due += 1;
      var srs = card && card.srs ? normalizeState(card.srs) : normalizeState(null);
      if (srs.lastRating === 'easy' || srs.intervalDays >= 14) mastered += 1;
      else if (srs.reps > 0 || srs.lastRating === 'hard') learning += 1;
    });
    return { total: list.length, due: due, learning: learning, mastered: mastered };
  }

  function getForecast(cards, days, nowMs) {
    var list = Array.isArray(cards) ? cards : [];
    var count = Math.max(1, Math.min(30, Number(days) || 7));
    var now = Number(nowMs) || Date.now();
    var buckets = [];
    for (var i = 0; i < count; i++) {
      var start = now + i * DAY_MS;
      var label = i === 0 ? '今日' : new Date(start).toISOString().slice(5, 10);
      buckets.push({ dayOffset: i, label: label, count: 0 });
    }
    list.forEach(function (card) {
      var srs = card && card.srs ? card.srs : card;
      var dueAt = srs ? Number(srs.dueAt || 0) : 0;
      if (!dueAt || dueAt <= now) {
        buckets[0].count += 1;
        return;
      }
      var diffDays = Math.floor((dueAt - now) / DAY_MS);
      if (diffDays >= 0 && diffDays < count) buckets[diffDays].count += 1;
    });
    return buckets;
  }

  function computeStreak(srsMap, nowMs) {
    var map = srsMap && typeof srsMap === 'object' ? srsMap : {};
    var daySet = Object.create(null);
    Object.keys(map).forEach(function (k) {
      var st = map[k];
      if (st && st.lastReviewedAt) {
        daySet[new Date(Number(st.lastReviewedAt)).toISOString().slice(0, 10)] = true;
      }
    });
    var now = Number(nowMs) || Date.now();
    var streak = 0;
    for (var i = 0; i < 365; i++) {
      var key = new Date(now - i * DAY_MS).toISOString().slice(0, 10);
      if (daySet[key]) streak += 1;
      else if (i > 0) break;
    }
    return streak;
  }

  root.ChatSavorSrsReview = {
    RATING_LABELS: RATING_LABELS,
    normalizeState: normalizeState,
    rateCard: rateCard,
    isDue: isDue,
    sortDueQueue: sortDueQueue,
    getStats: getStats,
    getForecast: getForecast,
    computeStreak: computeStreak
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
