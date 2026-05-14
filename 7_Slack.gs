// Slack.gs — Slack Block Kit notification for Facebook Lead Ads data.

const Slack = {

  /**
   * Send notification to Slack
   */
  notify(rowData, sheetName, rowNumber) {
    const lead = this._extract(rowData);

    const body = {
      text: `New lead from *${sheetName}* — ${lead.full_name || lead.phone || "New Entry"}`,
      blocks: [

        // ── Header ────────────────────────────────────────────────────────────
        {
          type: "header",
          text: {
            type:  "plain_text",
            text:  `🔔 New Lead — ${lead.campaign_name || sheetName}`,
            emoji: true
          }
        },

        // ── Primary lead info ─────────────────────────────────────────────────
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Name*\n${lead.full_name       || "—"}` },
            { type: "mrkdwn", text: `*Phone*\n${lead.phone          || "—"}` },
            { type: "mrkdwn", text: `*City*\n${lead.city            || "—"}` },
            { type: "mrkdwn", text: `*State*\n${lead.state          || "—"}` },
            { type: "mrkdwn", text: `*Date of Birth*\n${lead.date_of_birth   || "—"}` },
            { type: "mrkdwn", text: `*Education*\n${lead.education_level     || "—"}` },
          ]
        },

        // ── Divider ───────────────────────────────────────────────────────────
        { type: "divider" },

        // ── Ad / Campaign info ────────────────────────────────────────────────
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Campaign*\n${lead.campaign_name || "—"}` },
            { type: "mrkdwn", text: `*Ad*\n${lead.ad_name             || "—"}` },
            { type: "mrkdwn", text: `*Ad Set*\n${lead.adset_name      || "—"}` },
            { type: "mrkdwn", text: `*Form*\n${lead.form_name         || "—"}` },
            { type: "mrkdwn", text: `*Platform*\n${lead.platform      || "—"}` },
            { type: "mrkdwn", text: `*Organic*\n${lead.is_organic     || "—"}` },
          ]
        },

        // ── Lead status + IDs ─────────────────────────────────────────────────
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Lead Status*\n${lead.lead_status || "—"}` },
            { type: "mrkdwn", text: `*Lead ID*\n${lead.id             || "—"}` },
          ]
        },

        // ── Footer context ────────────────────────────────────────────────────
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
      method:             "post",
      contentType:        "application/json",
      payload:            JSON.stringify(body),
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
   * Extract lead data using Column Index (Most reliable for your current sheet structure)
   */
  _extract(rowData) {
    const lead = {};

    // Mapping based on your sheet columns (0-based index)
    lead.id              = rowData[0]  || null;   // Column Index 0
    lead.created_time    = rowData[1]  || null;   // Column Index 1
    lead.ad_id           = rowData[2]  || null;   // Column Index 2
    lead.ad_name         = rowData[3]  || null;   // Column Index 3
    lead.adset_id        = rowData[4]  || null;   // Column Index 4
    lead.adset_name      = rowData[5]  || null;   // Column Index 5
    lead.campaign_id     = rowData[6]  || null;   // Column Index 6
    lead.campaign_name   = rowData[7]  || null;   // Column Index 7
    lead.form_id         = rowData[8]  || null;   // Column Index 8
    lead.form_name       = rowData[9]  || null;   // Column Index 9
    lead.is_organic      = rowData[10] || null;   // Column Index 10
    lead.platform        = rowData[11] || null;   // Column Index 11
    lead.full_name       = rowData[12] || null;   // Column Index 12
    lead.phone           = rowData[13] || null;   // Column Index 13
    lead.date_of_birth   = rowData[14] || null;   // Column Index 14
    lead.city            = rowData[15] || null;   // Column Index 15
    lead.state           = rowData[16] || null;   // Column Index 16
    lead.education_level = rowData[17] || null;   // Column Index 17
    lead.lead_status     = rowData[18] || null;   // Column Index 18

    return lead;
  }
};