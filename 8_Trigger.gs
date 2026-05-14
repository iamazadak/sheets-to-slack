// Triggers.gs — Dispatch layer with race-condition protection.
//
// Trigger architecture (why these two, and not simple triggers):
//
//   onChange  (installable) — fires instantly on INSERT_ROW / INSERT_GRID.
//                             Must be installable because simple triggers
//                             cannot call UrlFetchApp (no external requests).
//
//   onTimeBased (installable) — fires every FALLBACK_INTERVAL_MIN minutes.
//                               Pure safety net: scans all sheets regardless.
//                               scanSheet() is a no-op if nothing changed,
//                               so this costs only one getLastRow() per sheet.
//
//   onEdit (simple) — NOT used. Cannot call UrlFetchApp or LockService.
//                     Fires on cell edits, not row insertions — wrong event.
//

const TriggerHandler = {

  /**
   * Handles INSERT_ROW and INSERT_GRID events.
   * Processes only the sheet that changed — does not scan all sheets.
   * Falls back to full scan only for sheets not yet tracked.
   */
  handle(e) {
    const lock = LockService.getScriptLock();

    // Wait up to 10s. If lock is held by another execution, bail cleanly.
    // onTimeBased will catch any rows missed within FALLBACK_INTERVAL_MIN minutes.
    if (!lock.tryLock(10000)) {
      AppLogger.warn("TriggerHandler.handle", "Lock contention — onTimeBased will handle missed rows");
      return;
    }

    try {

      // ── New sheet tab added ───────────────────────────────────────────────
      if (e.changeType === "INSERT_GRID") {
        Utilities.sleep(2000); // Let Sheets fully register the new tab
        Initialization.initializeAllSheets();
        AppLogger.info("TriggerHandler.handle", "New sheet detected and initialized");
        return;
      }

      // ── New row(s) added ──────────────────────────────────────────────────
      if (e.changeType === "INSERT_ROW") {
        const ss          = SpreadsheetApp.getActiveSpreadsheet();
        const activeSheet = ss.getActiveSheet();
        const sheetId     = activeSheet.getSheetId();
        const sheetName   = activeSheet.getName();

        // Skip system/log sheets
        if (CONFIG.SKIP_SHEETS.includes(sheetName)) return;

        const props   = PropertiesService.getScriptProperties();
        const isKnown = props.getProperty(`lastRow_${sheetId}`) !== null;

        if (isKnown) {
          // Fast path — scan only the sheet that actually changed
          AppLogger.info("TriggerHandler.handle", "INSERT_ROW — scanning changed sheet", { sheetName });
          Processing.scanSheet(activeSheet);
        } else {
          // Sheet exists but was never initialized.
          // INSERT_GRID may have been missed (trigger quota, timing race).
          // Initialize everything, then scan all.
          AppLogger.warn("TriggerHandler.handle", "Untracked sheet found — initializing all sheets", { sheetName });
          Initialization.initializeAllSheets(ss);
          ss.getSheets().forEach(sheet => {
            if (CONFIG.SKIP_SHEETS.includes(sheet.getName())) return;
            Processing.scanSheet(sheet);
          });
        }
      }

    } catch (err) {
      AppLogger.error("TriggerHandler.handle", err, { changeType: e.changeType });
    } finally {
      lock.releaseLock();
    }
  },

  /**
   * Time-based safety net — fires every CONFIG.FALLBACK_INTERVAL_MIN minutes.
   *
   * Deliberately simple: scan every sheet, drain DLQ.
   * scanSheet() exits immediately if nothing changed (currentLast <= prevLast),
   * so the real cost per run is just one getLastRow() call per sheet tab.
   *
   * Catches:
   *   - Rows missed when onChange bailed due to lock contention
   *   - Rows added via Sheets API (no onChange event fired)
   *   - Rows added via bulk paste that fired only one event for many rows
   *   - Any execution that crashed before advancing lastRow
   */
  handleTimeBased() {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) {
      AppLogger.warn("TriggerHandler.handleTimeBased", "Could not acquire lock — will retry next interval");
      return;
    }

    try {
      // ── 1. Retry failed API / Slack calls ──────────────────────────────────
      DeadLetterQueue.drain();

      // ── 2. Scan all sheets — no-op on each if nothing changed ──────────────
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const sheets = ss.getSheets().filter(s => !CONFIG.SKIP_SHEETS.includes(s.getName()));

      AppLogger.info("TriggerHandler.handleTimeBased", `Scanning ${sheets.length} sheet(s)`);

      sheets.forEach(sheet => {
        try {
          Processing.scanSheet(sheet);
        } catch (sheetErr) {
          // One bad sheet must not block others
          AppLogger.error("TriggerHandler.handleTimeBased", sheetErr, { sheet: sheet.getName() });
        }
      });

    } catch (err) {
      AppLogger.error("TriggerHandler.handleTimeBased", err);
    } finally {
      lock.releaseLock();
    }
  }
};
