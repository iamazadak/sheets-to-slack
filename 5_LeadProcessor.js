// LeadProcessor.gs — Core engine. Exponential backoff. Zero silent failures.

const LeadProcessor = {
  /**
   * Process a single lead row.
   * Writes TRUE/FALSE status back to the row regardless of outcome.
   * On partial failure, enqueues to Dead Letter Queue for retry.
   */
  processRow(rowData, sheet, rowNumber) {
    const sheetName = sheet.getName();
    const { apiCol, slackCol, waCol } = Initialization.getStatusCols(sheet);

    if (!apiCol || !slackCol || !waCol) {
      AppLogger.error("LeadProcessor.processRow", "Status columns not found", { sheetName, rowNumber });
      return;
    }

    AppLogger.info("LeadProcessor.processRow", `Processing row ${rowNumber}`, { sheet: sheetName });

    let apiSuccess = false;
    let slackSuccess = false;
    let waSuccess = false;

    try {
      // Step 1: CRM tracking — must succeed before anything else
      apiSuccess = this._execute(() => API.sendLead(rowData, sheetName, rowNumber), "API", sheetName, rowNumber);

      if (apiSuccess) {
        // Step 2: Slack notification
        slackSuccess = this._execute(() => Slack.notify(rowData, sheetName, rowNumber), "Slack", sheetName, rowNumber);

        // Step 3: WhatsApp — runs independently of Slack outcome
        waSuccess = this._execute(
          () => {
            const lead = LeadProcessor._buildLead(rowData, sheetName); // ← build lead object from rowData
            return sendWhatsAppMessage(lead);                          // ← calls 12_Whatsapp_API.gs directly
          },
          "WhatsApp", sheetName, rowNumber
        );
      } else {
        slackSuccess = false;
        waSuccess = false;
      }

    } catch (err) {
      AppLogger.error("LeadProcessor.processRow", err, { sheetName, rowNumber });
    }

    // Always write all three status columns
    sheet.getRange(rowNumber, apiCol, 1, 3).setValues([[apiSuccess, slackSuccess, waSuccess]]);

    // Log all three outcomes to Master Log
    AppLogger.logToSheet(CONFIG.MASTER_LOG, [
      new Date(), sheetName, rowNumber,
      apiSuccess ? "OK" : "FAIL",
      slackSuccess ? "OK" : "FAIL",
      waSuccess ? "OK" : "FAIL",
      JSON.stringify(rowData)
    ]);

    // DLQ: push if API failed OR WhatsApp failed (Slack is non-critical)
    if (!apiSuccess || !waSuccess) {
      DeadLetterQueue.push({
        sheetId: sheet.getSheetId(),
        rowNumber,
        rowData,
        sheetName,
        failedApi: !apiSuccess,
        failedSlack: !slackSuccess,
        failedWa: !waSuccess,
        enqueuedAt: Date.now()
      });
    }
  },

  /**
   * Builds a lead object from raw row data for use in WhatsApp / other consumers.
   * Adjust column indices to match your actual sheet layout.
   */
  _buildLead(rowData, sheetName) {
    return {
      name: String(rowData[12] || "").trim(),   // ← col A: lead name
      phone: String(rowData[13] || "").trim(),   // ← col B: phone number
      // add more fields here as needed, e.g.:
      // email:           String(rowData[2] || "").trim(),
      // productInterest: String(rowData[3] || "").trim(),
    };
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
      } catch (err) {
        // ← fixed: correct 3-arg signature (fn, msg, ctx)
        AppLogger.warn("LeadProcessor._execute", `Attempt ${attempt} failed for ${label}`, { sheetName, rowNumber, error: err.message });
      }

      if (attempt < CONFIG.MAX_RETRIES) {
        Utilities.sleep(CONFIG.RETRY_BASE_MS * Math.pow(2, attempt - 1));
      }
    }
    return false;
  }
};


// ─── Dead Letter Queue ────────────────────────────────────────────────────────

const DeadLetterQueue = {

  push(entry) {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(CONFIG.DLQ_KEY);
    const queue = raw ? JSON.parse(raw) : [];
    queue.push(entry);
    props.setProperty(CONFIG.DLQ_KEY, JSON.stringify(queue));
  },

  drain() {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(CONFIG.DLQ_KEY);
    if (!raw) return;

    const queue = JSON.parse(raw);
    if (!queue.length) return;

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const remaining = [];

    queue.forEach(entry => {
      const sheet = ss.getSheets().find(s => s.getSheetId() === entry.sheetId);
      if (!sheet) return;

      const { apiCol, slackCol, waCol } = Initialization.getStatusCols(sheet);

      let apiOk = !entry.failedApi;
      let slackOk = !entry.failedSlack;
      let waOk = !entry.failedWa;

      if (entry.failedApi) {
        apiOk = LeadProcessor._execute(
          () => API.sendLead(entry.rowData, entry.sheetName, entry.rowNumber),
          "API (DLQ)", entry.sheetName, entry.rowNumber
        );
      }

      if (entry.failedSlack && apiOk) {
        slackOk = LeadProcessor._execute(
          () => Slack.notify(entry.rowData, entry.sheetName, entry.rowNumber),
          "Slack (DLQ)", entry.sheetName, entry.rowNumber
        );
      } else if (!apiOk) {
        slackOk = false;
      }

      if (entry.failedWa && apiOk) {
        waOk = LeadProcessor._execute(
          () => {
            const lead = LeadProcessor._buildLead(entry.rowData, entry.sheetName); // ← same fix in DLQ
            return sendWhatsAppMessage(lead);
          },
          "WhatsApp (DLQ)", entry.sheetName, entry.rowNumber
        );
      } else if (!apiOk) {
        waOk = false;
      }

      sheet.getRange(entry.rowNumber, apiCol, 1, 3).setValues([[apiOk, slackOk, waOk]]);

      const retries = (entry.retries || 0) + 1;
      if ((!apiOk || !slackOk || !waOk) && retries < 3) {
        remaining.push({
          ...entry,
          failedApi: !apiOk,
          failedSlack: !slackOk,
          failedWa: !waOk,
          retries
        });
      }
    });

    props.setProperty(CONFIG.DLQ_KEY, JSON.stringify(remaining));
  }
};