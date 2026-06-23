// Code.gs — Entry points only. Zero logic lives here.

// ── Trigger entry points ───────────────────────────────────────────────────────

/**
 * Installable onChange trigger.
 * DO NOT rename — Apps Script resolves trigger handlers by function name.
 */
function onChange(e) {
  TriggerHandler.handle(e);
}

/**
 * Time-based fallback — fires every CONFIG.FALLBACK_INTERVAL_MIN minutes.
 * DO NOT rename — Apps Script resolves trigger handlers by function name.
 */
function onTimeBased() {
  TriggerHandler.handleTimeBased();
}

// ── Manual operations ──────────────────────────────────────────────────────────

/**
 * ONE-TIME SETUP — run this first, and any time you change config.gs.
 */
function setupTriggersAndInitialize() {
  Setup.run();
}

/**
 * MANUAL RESCAN — run if you suspect rows were missed.
 */
function manualRescan() {
  const ui = _getUiSafe();
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(30000)) {
    _alertSafe(ui, "Could not acquire lock", "A trigger is currently running. Wait a few seconds and try again.");
    return;
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheetsScanned = 0;

    ss.getSheets().forEach(sheet => {
      if (CONFIG.SKIP_SHEETS.includes(sheet.getName())) return;
      Processing.scanSheet(sheet);
      sheetsScanned++;
    });

    AppLogger.info("manualRescan", "Rescan complete", { sheetsScanned });
    _alertSafe(ui, "Rescan complete", `Scanned ${sheetsScanned} sheet(s).\nCheck MasterLog for any newly processed leads.`);
  } catch (err) {
    AppLogger.error("manualRescan", err);
    _alertSafe(ui, "Rescan failed", err.message);
  } finally {
    lock.releaseLock();
  }
}

/**
 * MANUAL DLQ DRAIN — force-retry all failed rows immediately.
 * Use after fixing a broken API URL, Slack webhook, or WhatsApp config.
 */
function manualDrainDLQ() {
  const ui = _getUiSafe();
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(30000)) {
    _alertSafe(ui, "Could not acquire lock", "A trigger is currently running. Wait a few seconds and try again.");
    return;
  }

  try {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(CONFIG.DLQ_KEY);
    const queueLen = raw ? JSON.parse(raw).length : 0;

    if (queueLen === 0) {
      _alertSafe(ui, "Dead Letter Queue is empty", "No failed rows to retry.");
      return;
    }

    DeadLetterQueue.drain();
    AppLogger.info("manualDrainDLQ", "DLQ drained", { rowsRetried: queueLen });
    _alertSafe(ui, "DLQ drain complete", `Retried ${queueLen} previously failed row(s).\nCheck ${CONFIG.COL_API}, ${CONFIG.COL_SLACK}, and ${CONFIG.COL_WHATSAPP} columns for updated status.`); // ← was hardcoded strings
  } catch (err) {
    AppLogger.error("manualDrainDLQ", err);
    _alertSafe(ui, "DLQ drain failed", err.message);
  } finally {
    lock.releaseLock();
  }
}

/**
 * MANUAL SWEEP BLANKS — Scans the entire sheet for rows that have data but
 * their status columns (API_Synced) are blank.
 * Useful if someone inserted a row in the middle of the sheet or a Google Sheets write failed.
 */
function manualSweepBlanks() {
  const ui = _getUiSafe();
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(30000)) {
    _alertSafe(ui, "Could not acquire lock", "A trigger is currently running. Wait a few seconds and try again.");
    return;
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let rowsProcessed = 0;

    ss.getSheets().forEach(sheet => {
      if (CONFIG.SKIP_SHEETS.includes(sheet.getName())) return;

      const { apiCol } = Initialization.getStatusCols(sheet);
      if (!apiCol) return;

      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return;

      // Read all statuses and data at once
      const statuses = sheet.getRange(2, apiCol, lastRow - 1, 1).getValues();
      const data = sheet.getRange(2, 1, lastRow - 1, apiCol - 1).getValues();

      statuses.forEach((statusRow, i) => {
        const isBlank = statusRow[0] === "" || statusRow[0] === null;
        const isDataEmpty = data[i].every(cell => cell === "" || cell === null);

        if (isBlank && !isDataEmpty) {
          const actualRowNumber = i + 2;
          AppLogger.info("manualSweepBlanks", `Found blank row ${actualRowNumber} in ${sheet.getName()}`);
          LeadProcessor.processRow(data[i], sheet, actualRowNumber);
          rowsProcessed++;
        }
      });
    });

    AppLogger.info("manualSweepBlanks", "Sweep complete", { rowsProcessed });
    _alertSafe(ui, "Sweep complete", `Found and processed ${rowsProcessed} blank row(s).`);
  } catch (err) {
    AppLogger.error("manualSweepBlanks", err);
    _alertSafe(ui, "Sweep failed", err.message);
  } finally {
    lock.releaseLock();
  }
}

/**
 * MANUAL RETRY FAILED ROWS — Scans the entire sheet for rows where any status is FALSE.
 * Selectively retries only the failed components (API, Slack, or WhatsApp) to avoid duplicates.
 * Useful if the DLQ missed rows due to properties storage limits.
 */
function manualRetryFailedRows() {
  const ui = _getUiSafe();
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(30000)) {
    _alertSafe(ui, "Could not acquire lock", "A trigger is currently running. Wait a few seconds and try again.");
    return;
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let rowsProcessed = 0;

    ss.getSheets().forEach(sheet => {
      if (CONFIG.SKIP_SHEETS.includes(sheet.getName())) return;

      const { apiCol } = Initialization.getStatusCols(sheet);
      if (!apiCol) return;

      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return;

      // Read all statuses and data at once
      const statuses = sheet.getRange(2, apiCol, lastRow - 1, 3).getValues();
      const data = sheet.getRange(2, 1, lastRow - 1, apiCol - 1).getValues();

      statuses.forEach((statusRow, i) => {
        // Parse statuses properly, accommodating for string "FALSE" or boolean false
        const isApiFalse = String(statusRow[0]).toUpperCase() === "FALSE";
        const isSlackFalse = String(statusRow[1]).toUpperCase() === "FALSE";
        const isWaFalse = String(statusRow[2]).toUpperCase() === "FALSE";

        if (isApiFalse || isSlackFalse || isWaFalse) {
          const actualRowNumber = i + 2;
          const sheetName = sheet.getName();
          const rowData = data[i];

          AppLogger.info("manualRetryFailedRows", `Found failed row ${actualRowNumber} in ${sheetName}`);

          let apiOk = !isApiFalse;
          let slackOk = !isSlackFalse;
          let waOk = !isWaFalse;

          if (isApiFalse) {
            apiOk = LeadProcessor._execute(
              () => API.sendLead(rowData, sheetName, actualRowNumber),
              "API (Manual Retry)", sheetName, actualRowNumber
            );
          }

          if (isSlackFalse && apiOk) {
            slackOk = LeadProcessor._execute(
              () => Slack.notify(rowData, sheetName, actualRowNumber),
              "Slack (Manual Retry)", sheetName, actualRowNumber
            );
          } else if (!apiOk) {
            slackOk = false;
          }

          if (isWaFalse && apiOk) {
            waOk = LeadProcessor._execute(
              () => {
                const lead = LeadProcessor._buildLead(rowData, sheetName);
                return sendWhatsAppMessage(lead);
              },
              "WhatsApp (Manual Retry)", sheetName, actualRowNumber
            );
          } else if (!apiOk) {
            waOk = false;
          }

          sheet.getRange(actualRowNumber, apiCol, 1, 3).setValues([[apiOk, slackOk, waOk]]);
          rowsProcessed++;
        }
      });
    });

    AppLogger.info("manualRetryFailedRows", "Retry complete", { rowsProcessed });
    _alertSafe(ui, "Retry complete", `Found and re-processed ${rowsProcessed} failed row(s).`);
  } catch (err) {
    AppLogger.error("manualRetryFailedRows", err);
    _alertSafe(ui, "Retry failed", err.message);
  } finally {
    lock.releaseLock();
  }
}

/**
 * MANUAL SHEET RESET — Reset tracking for a specific sheet.
 * Works from both Apps Script editor and Google Sheet.
 */
function manualResetSheet() {
  const ui = _getUiSafe();

  let sheetName;
  let targetRow = "1";

  if (ui) {
    // Running from Google Sheet → Show prompt for sheet name
    const nameResponse = ui.prompt(
      "Reset Sheet Tracking",
      "Enter the exact sheet tab name to reset (case-sensitive):",
      ui.ButtonSet.OK_CANCEL
    );

    if (nameResponse.getSelectedButton() !== ui.Button.OK) return;
    sheetName = nameResponse.getResponseText().trim();

    if (!sheetName) {
      ui.alert("Error", "No sheet name provided.", ui.ButtonSet.OK);
      return;
    }

    // Show prompt for row index
    const rowResponse = ui.prompt(
      "Set Target Row Pointer",
      `Enter the row number you want the pointer set to.\nThe system will process new leads starting from the NEXT row.\n(e.g., enter "1" to process everything from row 2 onwards):`,
      ui.ButtonSet.OK_CANCEL
    );

    if (rowResponse.getSelectedButton() === ui.Button.OK) {
      const parsedRow = parseInt(rowResponse.getResponseText().trim());
      if (!isNaN(parsedRow) && parsedRow >= 0) {
        targetRow = parsedRow.toString();
      } else {
        ui.alert("Error", "Invalid row number. Using default '1'.", ui.ButtonSet.OK);
      }
    }
  } else {
    // Running from Apps Script editor → Ask in console (fallback)
    sheetName = "Ads_lead_data1";   // ← Change this default to your sheet name
    targetRow = "1";                // ← Change this default to your target row
    console.log(`⚠️ No UI available. Using default sheet: "${sheetName}" and row: ${targetRow}`);
    console.log("Change the sheetName and targetRow variables in manualResetSheet() if needed.");
  }

  if (!sheetName) {
    console.log("❌ No sheet name provided.");
    return;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    console.log(`❌ Sheet "${sheetName}" not found.`);
    if (ui) ui.alert("Error", `Sheet "${sheetName}" not found.`, ui.ButtonSet.OK);
    return;
  }

  if (CONFIG.SKIP_SHEETS.includes(sheetName)) {
    console.log(`❌ Cannot reset system sheet: ${sheetName}`);
    if (ui) ui.alert("Error", `Cannot reset system sheet: ${sheetName}`, ui.ButtonSet.OK);
    return;
  }

  const sheetId = sheet.getSheetId();
  const props = PropertiesService.getScriptProperties();

  // Reset tracking
  props.setProperty(`lastRow_${sheetId}`, targetRow);
  props.deleteProperty(`colIndex_${sheetId}`);

  console.log(`✅ Sheet tracking reset successfully: ${sheetName} to row ${targetRow}`);
  console.log(`Next scan will process all rows starting from row ${parseInt(targetRow) + 1}.`);

  if (ui) {
    ui.alert("Success",
      `Tracking for sheet "${sheetName}" has been set to row ${targetRow}.\n\n` +
      `Next trigger or manualRescan will process all rows starting from row ${parseInt(targetRow) + 1}.`,
      ui.ButtonSet.OK);
  }
}

// ── Shared UI helpers (safe in any context) ────────────────────────────────────

/**
 * Returns the UI instance, or null if called from a trigger context.
 * Always use this instead of SpreadsheetApp.getUi() directly.
 */
function _getUiSafe() {
  try {
    return SpreadsheetApp.getUi();
  } catch (_) {
    return null;
  }
}

/**
 * Shows an alert if UI is available, otherwise logs to Stackdriver.
 * Never throws regardless of context.
 */
function _alertSafe(ui, title, body) {
  if (ui) {
    try {
      ui.alert(title, body, ui.ButtonSet.OK);
    } catch (_) {
      console.log(`[Alert] ${title}: ${body}`);
    }
  } else {
    console.log(`[Alert] ${title}: ${body}`);
  }
}

/**
 * DIAGNOSTICS — run this to instantly see the state of all tracking.
 * Prints to Stackdriver (Apps Script → Executions → expand run → logs).
 * Run this first whenever something isn't working.
 */
function runDiagnostics() {
  const ui = _getUiSafe();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const lines = [];

  lines.push("=== LEAD AUTOMATION DIAGNOSTICS ===\n");

  // ── Config check ────────────────────────────────────────────────────────
  lines.push("── CONFIG ──");
  lines.push(`  INTERAKT_API_URL:      ${CONFIG.INTERAKT_API_URL}`);       // ← was CONFIG.API_URL
  lines.push(`  INTERAKT_WHATSAPP_URL: ${CONFIG.INTERAKT_WHATSAPP_URL}`);  // ← NEW
  lines.push(`  SLACK_WEBHOOK:         ${CONFIG.SLACK_WEBHOOK}`);
  lines.push(`  MAX_RETRIES:           ${CONFIG.MAX_RETRIES}`);
  lines.push(`  SKIP_SHEETS:           ${CONFIG.SKIP_SHEETS.join(", ")}`);
  lines.push("");

  // ── Trigger check ────────────────────────────────────────────────────────
  lines.push("── TRIGGERS ──");
  const triggers = ScriptApp.getProjectTriggers();
  if (triggers.length === 0) {
    lines.push("NO TRIGGERS INSTALLED — run setupTriggersAndInitialize");
  } else {
    triggers.forEach(t => {
      lines.push(`${t.getHandlerFunction()} — ${t.getEventType()}`);
    });
  }
  lines.push("");

  // ── Per-sheet state ──────────────────────────────────────────────────────
  lines.push("── SHEET TRACKING ──");
  ss.getSheets().forEach(sheet => {
    const name = sheet.getName();
    const id = sheet.getSheetId();
    const lastRow = props.getProperty(`lastRow_${id}`);
    const colIdx = props.getProperty(`colIndex_${id}`);
    const actual = sheet.getLastRow();

    if (CONFIG.SKIP_SHEETS.includes(name)) {
      lines.push(`  [${name}] — SKIPPED (system sheet)`);
      return;
    }

    lines.push(`[${name}] (GID: ${id})`);
    lines.push(`lastRow tracked : ${lastRow || "NOT SET — sheet not initialized"}`);
    lines.push(`lastRow actual  : ${actual}`);
    lines.push(`unprocessed rows: ${lastRow ? Math.max(0, actual - parseInt(lastRow)) : "unknown"}`);
    lines.push(`colIndex cache  : ${colIdx || "NOT SET — status columns not confirmed"}`);
  });
  lines.push("");

  // ── DLQ state ───────────────────────────────────────────────────────────
  lines.push("── DEAD LETTER QUEUE ──");
  const dlq = all[CONFIG.DLQ_KEY];
  if (!dlq || JSON.parse(dlq).length === 0) {
    lines.push("Empty — no failed rows pending retry");
  } else {
    const queue = JSON.parse(dlq);
    lines.push(`${queue.length} row(s) pending retry:`);
    queue.forEach((entry, i) => {
      lines.push(
        `[${i + 1}] Sheet: ${entry.sheetName}, Row: ${entry.rowNumber}, ` +
        `failedApi: ${entry.failedApi}, failedSlack: ${entry.failedSlack}, ` +
        `failedWa: ${entry.failedWa || false}, retries: ${entry.retries || 0}` // ← failedWa added
      );
    });
  }

  const report = lines.join("\n");
  console.log(report);

  _alertSafe(ui, "Diagnostics complete", "Full report logged to Executions → expand latest run → logs.\n\nQuick summary:\n" +
    `Triggers: ${triggers.length}\n` +
    `Sheets tracked: ${ss.getSheets().filter(s => !CONFIG.SKIP_SHEETS.includes(s.getName())).length}\n` +
    `DLQ pending: ${dlq ? JSON.parse(dlq).length : 0}`
  );
}