// Initialization.gs — Sheet bootstrapping and status column management.

const Initialization = {

  /**
   * Idempotent: initialize tracking for all non-system sheets.
   * Safe to call multiple times.
   */
  initializeAllSheets(ss = SpreadsheetApp.getActiveSpreadsheet()) {
    const props = PropertiesService.getScriptProperties();
    ss.getSheets().forEach(sheet => {
      if (CONFIG.SKIP_SHEETS.includes(sheet.getName())) return;
      this._initSheet(sheet, props);
    });
  },

  _initSheet(sheet, props) {
    const sheetId = sheet.getSheetId();
    const key     = `lastRow_${sheetId}`;

    // ── Critical fix: always add status columns FIRST ──────────────────────
    // ensureStatusColumns() adds new columns to the sheet which changes
    // lastCol. We must do this before recording lastRow so that the column
    // count is stable when scanSheet() reads new row data.
    this.ensureStatusColumns(sheet);

    // Record the current last row AFTER status columns are added.
    // Only set if not already tracked — preserve existing progress on re-run.
    if (!props.getProperty(key)) {
      const lastRow = Math.max(sheet.getLastRow(), 1);
      props.setProperty(key, lastRow.toString());
      AppLogger.info("Initialization._initSheet", `Initialized sheet tracking`, {
        sheet: sheet.getName(),
        sheetId,
        lastRow
      });
    }
  },

  /**
   * Ensures API_Synced and Slack_Sent columns exist in row 1.
   * Rebuilds the column position cache every time to guarantee accuracy.
   * Does NOT use a fast-path cache skip — stale cache was causing silent failures.
   */
  ensureStatusColumns(sheet) {
    const sheetId  = sheet.getSheetId();
    const cacheKey = `colIndex_${sheetId}`;
    const props    = PropertiesService.getScriptProperties();

    // Always re-read headers — never trust cache alone for column positions.
    // The cache is only used by getStatusCols() for read speed after this confirms.
    let lastCol = sheet.getLastColumn();

    // Sheet is completely empty — nothing to do yet
    if (lastCol === 0) {
      AppLogger.warn("Initialization.ensureStatusColumns", "Sheet has no columns yet", {
        sheet: sheet.getName()
      });
      return;
    }

    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

    let apiCol   = headers.indexOf(CONFIG.COL_API)   + 1; // 0 if not found → falsy
    let slackCol = headers.indexOf(CONFIG.COL_SLACK)  + 1;

    // Add missing columns at the end
    if (!apiCol) {
      lastCol++;
      apiCol = lastCol;
      sheet.getRange(1, apiCol).setValue(CONFIG.COL_API);
      AppLogger.info("Initialization.ensureStatusColumns", `Added ${CONFIG.COL_API} column`, {
        sheet: sheet.getName(), col: apiCol
      });
    }

    if (!slackCol) {
      lastCol++;
      slackCol = lastCol;
      sheet.getRange(1, slackCol).setValue(CONFIG.COL_SLACK);
      AppLogger.info("Initialization.ensureStatusColumns", `Added ${CONFIG.COL_SLACK} column`, {
        sheet: sheet.getName(), col: slackCol
      });
    }

    // Style both header cells
    sheet.getRange(1, apiCol, 1, 2)
      .setBackground("#1a73e8")
      .setFontColor("#ffffff")
      .setFontWeight("bold");

    // Always write cache — guarantees getStatusCols() gets valid positions
    props.setProperty(cacheKey, JSON.stringify({ apiCol, slackCol }));

    AppLogger.info("Initialization.ensureStatusColumns", "Status columns confirmed", {
      sheet: sheet.getName(), apiCol, slackCol
    });
  },

  /**
   * Returns { apiCol, slackCol } for a sheet.
   * Calls ensureStatusColumns if cache is missing — never returns empty object.
   */
  getStatusCols(sheet) {
    const props    = PropertiesService.getScriptProperties();
    const cacheKey = `colIndex_${sheet.getSheetId()}`;
    const cached   = props.getProperty(cacheKey);

    if (cached) {
      const parsed = JSON.parse(cached);
      // Validate cache has real column numbers — not zeroes or undefined
      if (parsed.apiCol && parsed.slackCol) return parsed;
    }

    // Cache missing or invalid — rebuild it
    AppLogger.warn("Initialization.getStatusCols", "Cache miss or invalid — rebuilding", {
      sheet: sheet.getName()
    });
    this.ensureStatusColumns(sheet);

    const rebuilt = props.getProperty(cacheKey);
    if (!rebuilt) {
      // Sheet has no columns at all — cannot proceed
      AppLogger.error("Initialization.getStatusCols", "Could not resolve status columns — sheet may be empty", {
        sheet: sheet.getName()
      });
      return { apiCol: null, slackCol: null };
    }

    return JSON.parse(rebuilt);
  }
};