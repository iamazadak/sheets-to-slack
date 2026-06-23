// API.gs — Direct to Interakt 

const API = {

  sendLead(rowData, sheetName, rowNumber, headerMap) {
    const lead = this._buildLeadObject(rowData, headerMap);

    // === PHONE CLEANING ===
    let phone = String(lead.phone || "").trim();
    console.log(`Raw Phone: ${phone}`);

    phone = phone.replace(/^p:\+?/, "")
      .replace(/^\+?91/, "")
      .replace(/[^0-9]/g, "");

    if (phone.length > 10) phone = phone.slice(-10);
    console.log(`Cleaned Phone: ${phone || "(EMPTY)"}`);

    // === ID CLEANING — Remove "l:" prefix ===
    let userId = String(lead.id || `lead_${new Date().getTime()}`).trim();
    userId = userId.replace(/^l:/i, "");
    console.log(`Cleaned userId: ${userId}`);

    // === CAMPAIGN ID CLEANING — Remove "c:" prefix ===
    let campaignId = String(lead.campaign_id || "").trim();
    campaignId = campaignId.replace(/^c:/i, "");
    console.log(`Cleaned campaignId: ${campaignId}`);

    // Build Exact Interakt Payload
    const payload = {
      userId: userId,
      phoneNumber: phone,
      countryCode: "+91",
      traits: {
        name: lead.full_name || "",
        State: lead.state || "",
        City: lead.city || "",
        campaign_id: campaignId,
        campaign_name: lead.campaign_name || "",
        lead_source: "META",
        account_owner_email_crm: "srishti.baliyan@gramtarang.org.in",
        lead_status_crm: "New Lead",
        rank: "2"
      },
      add_to_sales_cycle: true
    };

    const options = {
      method: "post",
      contentType: "application/json",
      headers: {
        "Authorization": `Basic ${CONFIG.INTERAKT_API_KEY}`
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };

    try {
      console.log(`Sending to Interakt | Row ${rowNumber}`);
      const response = UrlFetchApp.fetch(CONFIG.INTERAKT_API_URL, options);
      const code = response.getResponseCode();
      console.log(`Interakt Response Code: ${code}`);

      if (code >= 200 && code < 300) {
        console.log("Successfully sent to Interakt");
        return true;
      } else {
        const body = response.getContentText();
        let parsedError = body;
        try {
          const j = JSON.parse(body);
          if (j.message) parsedError = j.message;
          else if (j.error) parsedError = JSON.stringify(j.error);
        } catch(e) {}
        
        const failMsg = `HTTP ${code}: ${parsedError}`;
        console.error("Interakt Failed", failMsg);
        throw new Error(failMsg);
      }

    } catch (error) {
      console.error("Exception calling Interakt:", error);
      throw error; // Rethrow to let LeadProcessor._execute catch it and log it to Error_Log
    }
  },

  _buildLeadObject(rowData, headerMap) {
    const getByIndex = (index) => {
      if (rowData && index < rowData.length) {
        const val = rowData[index];
        return val == null ? "" : String(val).trim();
      }
      return "";
    };

    const get = (field, fallbackIndex = -1) => {
      if (!headerMap || !CONFIG.FIELD_MAP) {
        return getByIndex(fallbackIndex);
      }

      const sheetHeader = CONFIG.FIELD_MAP[field];
      if (sheetHeader) {
        const idx = headerMap[sheetHeader];
        if (idx !== undefined) return getByIndex(idx);
      }
      return getByIndex(fallbackIndex);
    };

    return {
      id: get("id", 0),
      full_name: get("full_name", 12),
      phone: get("phone", 13),           // Try both mappings
      city: get("city", 14),
      state: get("state", 15),
      campaign_id: get("campaign_id", 6),
      campaign_name: get("campaign_name", 7)
    };
  }
};