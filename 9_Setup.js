// Setup.gs — Idempotent one-time setup. Safe to re-run at any time.

const Setup = {

  run() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // ── Detect context — getUi() throws if called from a trigger ────────────
    // We check this once and pass it through so all UI calls are guarded.
    let ui = null;
    try {
      ui = SpreadsheetApp.getUi();
    } catch (_) {
      // Running from a trigger context — no UI available.
      // This should never happen for setup, but guard anyway.
      AppLogger.warn("Setup.run", "getUi() unavailable — running headless");
    }

    // ── Step 1: Validate config before doing anything ────────────────────────
    const configErrors = this._validateConfig();
    if (configErrors.length > 0) {
      const msg = [
        "Setup blocked — update config.gs first:",
        ...configErrors.map(e => `  ✗ ${e}`)
      ].join("\n");

      AppLogger.error("Setup.run", msg);
      this._alert(ui, "Setup blocked — update config.gs first", msg);
      return;
    }

    // ── Step 2: Install triggers ─────────────────────────────────────────────
    try {
      const triggerReport = this._installTriggers(ss);

      // ── Step 3: Initialize all existing sheet tabs ───────────────────────
      Initialization.initializeAllSheets(ss);

      // ── Step 4: Clear stale dirty flags from any previous run ────────────
      this._clearDirtyFlags();

      // ── Step 5: Confirm ───────────────────────────────────────────────────
      const successMsg = [
        "Triggers installed:",
        `  • onChange    — fires instantly on new row / new sheet tab`,
        `  • onTimeBased — every ${CONFIG.FALLBACK_INTERVAL_MIN} min (fallback + DLQ drain)`,
        "",
        triggerReport,
        "",
        "Sheets initialized:",
        `  • Status columns (${CONFIG.COL_API}, ${CONFIG.COL_SLACK}, ${CONFIG.COL_WHATSAPP}) added to all tabs`, // ← COL_WHATSAPP added
        `  • MasterLog and Error_Log created on first lead`,
        "",
        "Config validated:",
        `  ✓ INTERAKT_API_URL      — ${CONFIG.INTERAKT_API_URL.slice(0, 50)}`,
        `  ✓ INTERAKT_WHATSAPP_URL — ${CONFIG.INTERAKT_WHATSAPP_URL.slice(0, 50)}`,  // ← NEW
        `  ✓ SLACK_WEBHOOK         — ${CONFIG.SLACK_WEBHOOK.slice(0, 50)}`,
      ].join("\n");

      AppLogger.info("Setup.run", "Setup completed successfully");
      this._alert(ui, "Setup complete", successMsg);

    } catch (err) {
      AppLogger.error("Setup.run", err);
      this._alert(ui, "Setup failed", err.message);
    }
  },

  // ── Safe UI wrapper ────────────────────────────────────────────────────────

  /**
   * Shows an alert if UI is available, otherwise logs to Stackdriver.
   * Prevents getUi() crashes when called from trigger context.
   */
  _alert(ui, title, body) {
    if (ui) {
      try {
        ui.alert(title, body, ui.ButtonSet.OK);
      } catch (err) {
        // getUi() was available but alert itself failed — log and move on
        AppLogger.warn("Setup._alert", `UI alert failed: ${title}`, { body });
      }
    } else {
      // No UI — surface everything to Stackdriver so it's not silent
      console.log(`[Setup] ${title}\n${body}`);
    }
  },

  // ── Config validation ──────────────────────────────────────────────────────

  _validateConfig() {
    const errors = [];

    const PLACEHOLDERS = [
      "your-api-endpoint",
      "YOUR/SLACK/WEBHOOK",
      "YOUR/WEBHOOK/HERE",
      "hooks.slack.com/services/YOUR",
      "example.com"
    ];

    const isPlaceholder = (val) =>
      !val || PLACEHOLDERS.some(p => val.includes(p));

    if (isPlaceholder(CONFIG.INTERAKT_API_URL)) {
      errors.push(`INTERAKT_API_URL is still a placeholder: "${CONFIG.INTERAKT_API_URL}"`);
    }
    if (isPlaceholder(CONFIG.INTERAKT_WHATSAPP_URL)) {                                        // ← NEW
      errors.push(`INTERAKT_WHATSAPP_URL is still a placeholder: "${CONFIG.INTERAKT_WHATSAPP_URL}"`);
    }
    if (isPlaceholder(CONFIG.SLACK_WEBHOOK)) {
      errors.push(`SLACK_WEBHOOK is still a placeholder: "${CONFIG.SLACK_WEBHOOK}"`);
    }
    if (!CONFIG.FALLBACK_INTERVAL_MIN || CONFIG.FALLBACK_INTERVAL_MIN < 1) {
      errors.push(`FALLBACK_INTERVAL_MIN must be >= 1 (current: "${CONFIG.FALLBACK_INTERVAL_MIN}")`);
    }
    if (!CONFIG.MAX_RETRIES || CONFIG.MAX_RETRIES < 1) {
      errors.push(`MAX_RETRIES must be >= 1 (current: "${CONFIG.MAX_RETRIES}")`);
    }

    return errors;
  },

  // ── Trigger installation ───────────────────────────────────────────────────

  _installTriggers(ss) {
    const existing = ScriptApp.getProjectTriggers();
    let removed = 0;

    existing.forEach(t => {
      const fn = t.getHandlerFunction();
      if (fn === "onChange" || fn === "onTimeBased") {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });

    ScriptApp.newTrigger("onChange")
      .forSpreadsheet(ss)
      .onChange()
      .create();

    ScriptApp.newTrigger("onTimeBased")
      .timeBased()
      .everyMinutes(CONFIG.FALLBACK_INTERVAL_MIN)
      .create();

    const report = removed > 0
      ? `  (removed ${removed} stale trigger(s) before reinstalling)`
      : `  (clean install — no stale triggers found)`;

    AppLogger.info("Setup._installTriggers", "Triggers installed", { removed });
    return report;
  },

  // ── Utility ───────────────────────────────────────────────────────────────

  _clearDirtyFlags() {
    const props = PropertiesService.getScriptProperties();
    const dirtyKeys = props.getKeys().filter(k => k.startsWith("dirty_"));
    dirtyKeys.forEach(k => props.deleteProperty(k));
    if (dirtyKeys.length > 0) {
      AppLogger.info("Setup._clearDirtyFlags", `Cleared ${dirtyKeys.length} stale dirty flag(s)`);
    }
  }
};