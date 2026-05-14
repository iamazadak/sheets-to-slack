// LeadProcessor.gs — Core engine. Exponential backoff. Zero silent failures.

const LeadProcessor = {

  /**
   * Process a single lead row.
   * Writes TRUE/FALSE status back to the row regardless of outcome.
   * On partial failure, enqueues to Dead Letter Queue for retry.
   */
  processRow(rowData, sheet, rowNumber) {
    const sheetName = sheet.getName();
    const { apiCol, slackCol } = Initialization.getStatusCols(sheet);

    if (!apiCol || !slackCol) {
      AppLogger.error("LeadProcessor.processRow", "Status column positions not found", { sheetName, rowNumber });
      return;
    }

    AppLogger.info("LeadProcessor.processRow", `Processing`, { sheet: sheetName, row: rowNumber });

    const apiSuccess   = this._execute(() => API.sendLead(rowData, sheetName, rowNumber), "API",   sheetName, rowNumber);
    const slackSuccess = this._execute(() => Slack.notify(rowData, sheetName, rowNumber), "Slack", sheetName, rowNumber);

    // Write both status columns in ONE Sheets API call (range of 2 cells)
    // Previously 2 separate setValue() calls — now halved
    sheet.getRange(rowNumber, apiCol, 1, 2).setValues([[apiSuccess, slackSuccess]]);

    // Log to master log
    AppLogger.logToSheet(CONFIG.MASTER_LOG, [
      new Date(), sheetName, rowNumber,
      apiSuccess ? "OK" : "FAIL",
      slackSuccess ? "OK" : "FAIL",
      JSON.stringify(rowData)
    ]);

    // Push failures to DLQ for retry on next time-based run
    if (!apiSuccess || !slackSuccess) {
      DeadLetterQueue.push({
        sheetId:    sheet.getSheetId(),
        rowNumber,
        rowData,
        sheetName,
        failedApi:   !apiSuccess,
        failedSlack: !slackSuccess,
        enqueuedAt:  Date.now()
      });
    }
  },

  /**
   * Exponential backoff executor.
   * Attempt 1: immediate
   * Attempt 2: wait BASE_MS (1s)
   * Attempt 3: wait BASE_MS * 2 (2s)
   * Returns true on first success, false after all attempts exhausted.
   */
  _execute(fn, label, sheetName, rowNumber) {
    for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
      try {
        const result = fn();
        if (result) return true;
        throw new Error(`${label} returned falsy on attempt ${attempt}`);
      } catch (err) {
        AppLogger.warn("LeadProcessor._execute", `Attempt ${attempt}/${CONFIG.MAX_RETRIES} failed for ${label}`, {
          error: err.message, sheetName, rowNumber
        });
        if (attempt < CONFIG.MAX_RETRIES) {
          Utilities.sleep(CONFIG.RETRY_BASE_MS * Math.pow(2, attempt - 1));
        }
      }
    }
    AppLogger.error("LeadProcessor._execute", `All ${CONFIG.MAX_RETRIES} attempts failed for ${label}`, { sheetName, rowNumber });
    return false;
  }
};


// ─── Dead Letter Queue ────────────────────────────────────────────────────────
// Stores failed rows in PropertiesService. Drained by the time-based trigger.

const DeadLetterQueue = {

  push(entry) {
    const props = PropertiesService.getScriptProperties();
    const raw   = props.getProperty(CONFIG.DLQ_KEY);
    const queue = raw ? JSON.parse(raw) : [];
    queue.push(entry);
    props.setProperty(CONFIG.DLQ_KEY, JSON.stringify(queue));
  },

  drain() {
    const props = PropertiesService.getScriptProperties();
    const raw   = props.getProperty(CONFIG.DLQ_KEY);
    if (!raw) return;

    const queue = JSON.parse(raw);
    if (!queue.length) return;

    const ss        = SpreadsheetApp.getActiveSpreadsheet();
    const remaining = [];

    queue.forEach(entry => {
      const sheet = ss.getSheets().find(s => s.getSheetId() === entry.sheetId);
      if (!sheet) return; // Sheet was deleted — drop it

      const { apiCol, slackCol } = Initialization.getStatusCols(sheet);

      // Only retry the actions that failed
      let apiOk   = !entry.failedApi;   // Already succeeded — don't retry
      let slackOk = !entry.failedSlack;

      if (entry.failedApi) {
        apiOk = LeadProcessor._execute(
          () => API.sendLead(entry.rowData, entry.sheetName, entry.rowNumber),
          "API (DLQ)", entry.sheetName, entry.rowNumber
        );
      }
      if (entry.failedSlack) {
        slackOk = LeadProcessor._execute(
          () => Slack.notify(entry.rowData, entry.sheetName, entry.rowNumber),
          "Slack (DLQ)", entry.sheetName, entry.rowNumber
        );
      }

      // Batched write — 1 Sheets API call for both status columns
      sheet.getRange(entry.rowNumber, apiCol, 1, 2).setValues([[apiOk, slackOk]]);

      // If still failing, keep in queue (up to 3 total attempts across runs)
      const retries = (entry.retries || 0) + 1;
      if ((!apiOk || !slackOk) && retries < 3) {
        remaining.push({ ...entry, failedApi: !apiOk, failedSlack: !slackOk, retries });
      }
    });

    props.setProperty(CONFIG.DLQ_KEY, JSON.stringify(remaining));
  }
};
