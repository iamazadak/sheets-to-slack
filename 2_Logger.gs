// Logger.gs — Structured logging: Stackdriver + sheet-based audit trail.
// Named AppLogger to avoid shadowing Apps Script's built-in Logger object.

const AppLogger = {

  info(fn, msg, ctx = {}) {
    console.info(`[INFO] [${fn}] ${msg}`, ctx);
  },

  warn(fn, msg, ctx = {}) {
    console.warn(`[WARN] [${fn}] ${msg}`, ctx);
    this.logToSheet(CONFIG.ERROR_LOG, [new Date(), "WARN", fn, msg, JSON.stringify(ctx)]);
  },

  error(fn, errOrMsg, ctx = {}) {
    const msg = errOrMsg instanceof Error ? errOrMsg.message : String(errOrMsg);
    const stack = errOrMsg instanceof Error ? errOrMsg.stack : "";
    console.error(`[ERROR] [${fn}] ${msg}`, ctx);
    this.logToSheet(CONFIG.ERROR_LOG, [new Date(), "ERROR", fn, msg, JSON.stringify(ctx), stack]);
  },

  /**
   * Appends a row to a named log sheet.
   * Creates the sheet + header if it doesn't exist.
   * Wrapped in try/catch — logging must NEVER crash the main flow.
   */
  logToSheet(sheetName, rowData) {
    try {
      const ss    = SpreadsheetApp.getActiveSpreadsheet();
      let sheet   = ss.getSheetByName(sheetName);

      if (!sheet) {
        sheet = ss.insertSheet(sheetName);

        const headers = sheetName === CONFIG.ERROR_LOG
          ? ["Timestamp", "Level", "Function", "Message", "Context", "Stack"]
          : ["Timestamp", "Sheet", "Row", "API", "Slack", "Lead Data"];

        sheet.appendRow(headers);
        const bg = sheetName === CONFIG.ERROR_LOG ? "#ea4335" : "#1a73e8";
        sheet.getRange(1, 1, 1, headers.length)
          .setBackground(bg)
          .setFontColor("#ffffff")
          .setFontWeight("bold");

        // Freeze header row
        sheet.setFrozenRows(1);
      }

      sheet.appendRow(rowData);
    } catch (logErr) {
      // Absolute last resort — only Stackdriver available here
      console.error("AppLogger.logToSheet failed:", logErr.message);
    }
  }
};
