/**
 * SleepEaseTech — Session Logger
 * Tracks snore episodes over a night session and persists history to
 * localStorage for the morning report.
 */

const SESSIONS_STORAGE_KEY = 'sleepease.sessions';
const EPISODE_MERGE_GAP_MS = 30000; // gaps under 30 s merge into one episode
const MAX_STORED_SESSIONS = 14;

class SessionLogger {
  constructor() {
    this.session = null;
    this._openEpisode = null;
  }

  startSession(mode) {
    this.session = {
      id: Utils.uid(),
      mode,
      start: Date.now(),
      end: Date.now(),
      complete: false,
      episodes: []
    };
    this._openEpisode = null;
    // Persist immediately so the session exists in storage from the very
    // start — even if the tab is closed or killed before Stop, the night
    // is recoverable (finalizeDangling on next load closes it cleanly).
    this._persist();
  }

  /**
   * Heartbeat — keep the stored session's end time and open-episode stats
   * current, so an interrupted night still has an accurate duration.
   * Call periodically while running.
   */
  heartbeat() {
    if (!this.session) return;
    this.session.end = Date.now();
    this._persist();
  }

  /**
   * Detector entered ACTIVE
   */
  onSnoreStart() {
    if (!this.session) return;
    const now = Date.now();
    const last = this.session.episodes[this.session.episodes.length - 1];

    if (!this._openEpisode && last && now - last.end < EPISODE_MERGE_GAP_MS) {
      // Brief gap — resume the previous episode instead of opening a new one
      this._openEpisode = last;
      this._openEpisode.end = null;
    } else if (!this._openEpisode) {
      this._openEpisode = {
        start: now,
        end: null,
        peakConfidence: 0,
        meanLevelDb: null,
        _levelTicks: 0
      };
      this.session.episodes.push(this._openEpisode);
    }
    // Persist on episode start too (not just end), so an episode in
    // progress survives an interruption.
    this._persist();
  }

  /**
   * Detector fully released (IDLE)
   */
  onSnoreEnd() {
    if (this._openEpisode) {
      this._openEpisode.end = Date.now();
      this._openEpisode = null;
      this._persist();
    }
  }

  /**
   * Per-tick stats while an episode is open
   */
  onTick(score, levelDb) {
    const ep = this._openEpisode;
    if (!ep) return;
    ep.peakConfidence = Math.max(ep.peakConfidence, score);
    ep._levelTicks = (ep._levelTicks || 0) + 1;
    ep.meanLevelDb = ep.meanLevelDb === null || ep.meanLevelDb === undefined
      ? levelDb
      : ep.meanLevelDb + (levelDb - ep.meanLevelDb) / ep._levelTicks;
  }

  endSession() {
    if (!this.session) return null;
    if (this._openEpisode) {
      this._openEpisode.end = Date.now();
      this._openEpisode = null;
    }
    this.session.end = Date.now();
    this.session.complete = true;
    this._persist();
    const finished = this.session;
    this.session = null;
    return finished;
  }

  /**
   * On app startup, close out any session left incomplete by a crash,
   * tab discard, or reload (no clean Stop). The heartbeat already kept
   * `end` current; here we just close any open episode and mark it done
   * so it renders cleanly in History.
   */
  static finalizeDangling() {
    const all = Utils.loadJSON(SESSIONS_STORAGE_KEY, []);
    let changed = false;
    for (const session of all) {
      if (session.complete) continue;
      let lastTime = session.start;
      for (const ep of session.episodes) {
        if (ep.end) lastTime = Math.max(lastTime, ep.end);
        else lastTime = Math.max(lastTime, ep.start);
      }
      if (session.end) lastTime = Math.max(lastTime, session.end);
      for (const ep of session.episodes) {
        if (!ep.end) ep.end = lastTime;
      }
      session.end = lastTime;
      session.complete = true;
      changed = true;
    }
    if (changed) Utils.saveJSON(SESSIONS_STORAGE_KEY, all);
    return all.length;
  }

  /**
   * Aggregate stats for the report
   */
  static summarize(session) {
    const episodes = session.episodes.filter((e) => e.end);
    const totalSnoreMs = episodes.reduce((sum, e) => sum + (e.end - e.start), 0);
    const longest = episodes.reduce(
      (best, e) => (e.end - e.start > (best ? best.end - best.start : 0) ? e : best),
      null
    );
    return {
      durationMs: (session.end || Date.now()) - session.start,
      episodeCount: episodes.length,
      totalSnoreMs,
      longest,
      episodes
    };
  }

  /**
   * Per-hour snore seconds for the report chart
   */
  static hourlyBreakdown(session) {
    const end = session.end || Date.now();
    const hours = Math.max(1, Math.ceil((end - session.start) / 3600000));
    const buckets = new Array(hours).fill(0);
    for (const ep of session.episodes) {
      if (!ep.end) continue;
      // Distribute episode time across the hour buckets it spans
      let t = ep.start;
      while (t < ep.end) {
        const idx = Math.min(hours - 1, Math.floor((t - session.start) / 3600000));
        const bucketEnd = session.start + (idx + 1) * 3600000;
        const sliceEnd = Math.min(ep.end, bucketEnd);
        buckets[idx] += (sliceEnd - t) / 1000;
        t = sliceEnd;
      }
    }
    return buckets;
  }

  _persist() {
    if (!this.session) return;
    const all = Utils.loadJSON(SESSIONS_STORAGE_KEY, []);
    const idx = all.findIndex((s) => s.id === this.session.id);
    // Strip private counters before storage
    const clean = {
      ...this.session,
      episodes: this.session.episodes.map(({ _levelTicks, ...e }) => e)
    };
    if (idx >= 0) all[idx] = clean;
    else all.push(clean);
    while (all.length > MAX_STORED_SESSIONS) all.shift();
    Utils.saveJSON(SESSIONS_STORAGE_KEY, all);
  }

  static loadHistory() {
    return Utils.loadJSON(SESSIONS_STORAGE_KEY, []);
  }

  /**
   * Build a self-describing export payload for a session (raw data plus a
   * computed summary), so a shared file is analyzable on its own.
   */
  static toExport(session) {
    const summary = SessionLogger.summarize(session);
    return {
      app: 'SleepEaseTech',
      exportVersion: 1,
      session: {
        id: session.id,
        mode: session.mode,
        start: session.start,
        startISO: new Date(session.start).toISOString(),
        end: session.end,
        endISO: session.end ? new Date(session.end).toISOString() : null,
        episodes: session.episodes
      },
      summary: {
        durationSeconds: Math.round(summary.durationMs / 1000),
        episodeCount: summary.episodeCount,
        totalSnoreSeconds: Math.round(summary.totalSnoreMs / 1000),
        longestEpisodeSeconds: summary.longest
          ? Math.round((summary.longest.end - summary.longest.start) / 1000)
          : 0
      },
      hourlySnoreSeconds: SessionLogger.hourlyBreakdown(session)
    };
  }

  /**
   * Export payload for the whole stored history.
   */
  static exportAll() {
    return {
      app: 'SleepEaseTech',
      exportVersion: 1,
      exportedAtISO: new Date().toISOString(),
      sessions: SessionLogger.loadHistory().map((s) => SessionLogger.toExport(s))
    };
  }

  static clearHistory() {
    try {
      localStorage.removeItem(SESSIONS_STORAGE_KEY);
    } catch (e) {
      /* non-fatal */
    }
  }
}
