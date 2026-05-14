// API.gs — Fixed & Improved

const API = {

    sendLead(rowData, sheetName, rowNumber, headerMap) {
    const lead = this._buildLeadObject(rowData, headerMap);
    
    const payload = {
      source:   sheetName,
      row:      rowNumber,
      sent_at:  new Date().toISOString(),
      lead:     lead
    };

    const jsonPayload = JSON.stringify(payload);

    console.log("📤 SENDING PAYLOAD:");
    console.log(jsonPayload);

    const res = UrlFetchApp.fetch(CONFIG.API_URL, {
      method: "post",
      contentType: "application/json",
      payload: jsonPayload,
      muteHttpExceptions: true
    });

    console.log(`📥 Response Code: ${res.getResponseCode()}`);
    console.log(`Response Body: ${res.getContentText()}`);

    return res.getResponseCode() >= 200 && res.getResponseCode() < 300;
  },

  _buildLeadObject(rowData, headerMap) {
    // Fallback: Direct position mapping based on your CSV structure
    const getByIndex = (index) => {
      if (rowData && index < rowData.length) {
        const val = rowData[index];
        return val == null ? "" : String(val).trim();
      }
      return "";
    };

    // Try header mapping first, fallback to position
    const get = (field, fallbackIndex = -1) => {
      if (!headerMap) return getByIndex(fallbackIndex);
      
      const sheetHeader = this._reverseFieldMap[field];
      if (sheetHeader) {
        const idx = headerMap[sheetHeader];
        if (idx !== undefined) {
          const val = rowData[idx];
          return val == null ? "" : String(val).trim();
        }
      }
      return getByIndex(fallbackIndex);
    };

    return {
      id:              get("id", 0),
      created_time:    get("created_time", 1),

      ad_id:           get("ad_id", 2),
      ad_name:         get("ad_name", 3),
      adset_id:        get("adset_id", 4),
      adset_name:      get("adset_name", 5),
      campaign_id:     get("campaign_id", 6),
      campaign_name:   get("campaign_name", 7),
      form_id:         get("form_id", 8),
      form_name:       get("form_name", 9),

      is_organic:      get("is_organic", 10).toLowerCase() === "true" || 
                       get("is_organic", 10) === "1",

      platform:        get("platform", 11),

      full_name:       get("full_name", 12),
      phone:           get("phone", 13),
      date_of_birth:   get("date_of_birth", 14),
      city:            get("city", 15),
      state:           get("state", 16),
      education_level: get("education_level", 17),
      lead_status:     get("lead_status", 18) || "CREATED",

      _raw: rowData
    };
  },

  get _reverseFieldMap() {
    if (this.__reverseFieldMap) return this.__reverseFieldMap;
    
    this.__reverseFieldMap = {};
    Object.entries(CONFIG.FIELD_MAP || {}).forEach(([sheetHeader, apiField]) => {
      this.__reverseFieldMap[apiField] = sheetHeader;
    });
    return this.__reverseFieldMap;
  }
};