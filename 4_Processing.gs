// Processing.gs — Reliable new-row detection. Header-aware.
//
// Note: dirty flag helpers (markDirty, getDirtySheetIds, clearDirty) have been
// removed. The time-based fallback now scans all sheets unconditionally.
// scanSheet() is a no-op if nothing changed — cost is one getLastRow() per sheet.

const Processing = {

  /**
   * Scans a sheet for unprocessed rows since the last known position.
   *
   * Reads only data columns (excludes API_Synced and Slack_Sent columns)
   * so status values are never sent to the API as lead data.
   *
   * No-op if currentLast <= prevLast — safe to call on every sheet every run.
   */
  scanSheet(sheet) {
    const props       = PropertiesService.getScriptProperties();
    const sheetId     = sheet.getSheetId();
    const key         = `lastRow_${sheetId}`;
    const prevLast    = parseInt(props.getProperty(key) || "1");
    const currentLast = sheet.getLastRow();

    // Nothing new — exit immediately, zero additional Sheets API calls
    if (currentLast <= prevLast) return;

    // Get status column positions — also ensures columns exist
    const { apiCol, slackCol } = Initialization.getStatusCols(sheet);

    if (!apiCol || !slackCol) {
      AppLogger.error("Processing.scanSheet", "Cannot resolve status columns — aborting", {
        sheet: sheet.getName()
      });
      return;
    }

    // Read ONLY data columns — everything before the first status column.
    // e.g. if apiCol = 6: read columns 1–5 only.
    const dataColCount = apiCol - 1;

    if (dataColCount <= 0) {
      AppLogger.error("Processing.scanSheet", "No data columns found — sheet may only have status headers", {
        sheet: sheet.getName(), apiCol
      });
      return;
    }

    const numNew    = currentLast - prevLast;
    const newValues = sheet.getRange(prevLast + 1, 1, numNew, dataColCount).getValues();

    AppLogger.info("Processing.scanSheet", `Found ${numNew} new row(s) to process`, {
      sheet: sheet.getName(), from: prevLast + 1, to: currentLast
    });

    newValues.forEach((rowData, i) => {
      const rowNumber = prevLast + 1 + i;

      // Skip completely empty rows — artifacts of formatting or bulk paste
      if (rowData.every(cell => cell === "" || cell === null)) {
        AppLogger.info("Processing.scanSheet", `Row ${rowNumber} is empty — skipping`, {
          sheet: sheet.getName()
        });
        return;
      }

      LeadProcessor.processRow(rowData, sheet, rowNumber);
    });

    // Advance pointer AFTER all rows processed.
    // If script crashes mid-batch, pointer stays at prevLast
    // and onTimeBased will reprocess from that point.
    props.setProperty(key, currentLast.toString());
  }
};
