/// Slack.gs
const Slack = {

  notify(rowData, sheetName, rowNumber) {
    if (!rowData || rowData.length === 0) {
      AppLogger.warn("Slack.notify", "Empty rowData received", { sheetName, rowNumber });
      return false;
    }

    const lead = this._extract(rowData);

    AppLogger.info("Slack.notify", "Extracted lead data", {
      full_name: lead.full_name,
      phone_number: lead.phone_number,
      campaign_name: lead.campaign_name,
      has_data: Object.values(lead).some(v => v != null)
    });

    const body = {
      text: `New Lead from *${sheetName}* — ${lead.full_name || lead.phone_number || "New Entry"}`,
      blocks: [

        // ── Header ────────────────────────────────────────────────────────────
        {
          type: "header",
          text: {
            type: "plain_text",
            text: `🔔 New Lead — ${lead.campaign_name || sheetName}`,
            emoji: true
          }
        },

        // ── Primary Lead Information ──────────────────────────────────────────
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Name*\n${lead.full_name || "—"}` },
            { type: "mrkdwn", text: `*Phone*\n${lead.phone_number || "—"}` },
            { type: "mrkdwn", text: `*City*\n${lead.city || "—"}` },
            { type: "mrkdwn", text: `*State*\n${lead.state || "—"}` },
            { type: "mrkdwn", text: `*Campaign Name*\n${lead.campaign_name || "—"}` },
            { type: "mrkdwn", text: `*Campaign ID*\n${lead.campaign_id || "—"}` },
            { type: "mrkdwn", text: `*Lead ID*\n${lead.id || "—"}` },
          ]
        },

        // ── Divider ───────────────────────────────────────────────────────────
        { type: "divider" },

        // ── Footer ────────────────────────────────────────────────────────────
        {
          type: "context",
          elements: [{
            type: "mrkdwn",
            text: `Sheet: *${sheetName}* · Row: *${rowNumber}* · Created: *${lead.created_time || "—"}* · ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`
          }]
        }
      ]
    };

    const res = UrlFetchApp.fetch(CONFIG.SLACK_WEBHOOK, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });

    const ok = res.getResponseCode() === 200 && res.getContentText() === "ok";
    if (!ok) {
      AppLogger.warn("Slack.notify", "Unexpected response", {
        code: res.getResponseCode(),
        body: res.getContentText().slice(0, 100)
      });
    }
    return ok;
  },

  /**
   * Extract lead data using correct Column Index (0-based)
   */
  _extract(rowData) {
    const lead = {};

    lead.id = rowData[0] || null;
    lead.created_time = rowData[1] || null;
    lead.ad_id = rowData[2] || null;
    lead.ad_name = rowData[3] || null;
    lead.adset_id = rowData[4] || null;
    lead.adset_name = rowData[5] || null;
    lead.campaign_id = rowData[6] || null;
    lead.campaign_name = rowData[7] || null;
    lead.form_id = rowData[8] || null;
    lead.form_name = rowData[9] || null;
    lead.is_organic = rowData[10] || null;
    lead.platform = rowData[11] || null;
    lead.full_name = rowData[12] || null;
    lead.phone_number = rowData[13] || null;
    lead.city = rowData[14] || null;
    lead.state = rowData[15] || null;;
    lead.lead_status = rowData[16] || null;

    return lead;
  }
};