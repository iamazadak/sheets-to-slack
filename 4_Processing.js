// Processing.gs — Reliable new-row detection. Header-aware.
//
// Note: dirty flag helpers (markDirty, getDirtySheetIds, clearDirty) have been
// removed. The time-based fallback now scans all sheets unconditionally.
// scanSheet() is a no-op if nothing changed — cost is one getLastRow() per sheet.

const Processing = {

  /**
   * Scans a sheet for unprocessed rows since the last known position.
   *
   * Reads only data columns (excludes API_Synced, Slack_Sent, and WA_Sent columns)
   * so status values are never sent to the API as lead data.
   *
   * No-op if currentLast <= prevLast — safe to call on every sheet every run.
   */
  scanSheet(sheet) {
    const props = PropertiesService.getScriptProperties();
    const sheetId = sheet.getSheetId();
    const key = `lastRow_${sheetId}`;
    const prevLast = parseInt(props.getProperty(key) || "1");
    const currentLast = sheet.getLastRow();

    AppLogger.info("Processing.scanSheet", "Scan check", {
      sheet: sheet.getName(),
      prevLast,
      currentLast,
      hasNewRows: currentLast > prevLast
    });

    // Nothing new → exit immediately
    if (currentLast <= prevLast) return;

    const { apiCol, slackCol, waCol } = Initialization.getStatusCols(sheet);

    if (!apiCol || !slackCol || !waCol) {
      AppLogger.error("Processing.scanSheet", "Status columns not found", { sheet: sheet.getName() });
      return;
    }

    // Data columns are everything to the left of the first status column (apiCol).
    const dataColCount = apiCol - 1;
    if (dataColCount <= 0) return;

    const numNew = currentLast - prevLast;
    const newValues = sheet.getRange(prevLast + 1, 1, numNew, dataColCount).getValues();

    AppLogger.info("Processing.scanSheet", `Found ${numNew} new row(s)`, {
      sheet: sheet.getName(), from: prevLast + 1, to: currentLast
    });

    // Process each new row safely
    newValues.forEach((rowData, i) => {
      const rowNumber = prevLast + 1 + i;

      // Skip empty rows
      if (rowData.every(cell => cell === "" || cell === null)) {
        AppLogger.info("Processing.scanSheet", `Skipping empty row ${rowNumber}`);
        return;
      }

      try {
        LeadProcessor.processRow(rowData, sheet, rowNumber);
      } catch (err) {
        // CRITICAL: catch error so one bad row doesn't stop others
        AppLogger.error("Processing.scanSheet", err, {        // ← err is an Error object, handled correctly by AppLogger.error
          sheet: sheet.getName(),
          row: rowNumber,
          message: "Row processing failed but continuing to next row"
        });
      }
    });

    // Update pointer ONLY after attempting all new rows
    props.setProperty(key, currentLast.toString());
    AppLogger.info("Processing.scanSheet", `Advanced lastRow pointer to ${currentLast}`, {
      sheet: sheet.getName()
    });
  }
};