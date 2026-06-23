// config.gs — Single source of truth.

const CONFIG = {

  // ─── REQUIRED ─────────────────────────────────────────────────────────────
  INTERAKT_API_URL: "https://api.interakt.ai/v1/public/track/users/",
  INTERAKT_API_KEY: "",   // ← Paste your real key here
  INTERAKT_WHATSAPP_URL: "https://api.interakt.ai/v1/public/message/",        // ← NEW: WhatsApp message endpoint
  SLACK_WEBHOOK: "",


  // ─── FIELD MAP (Header → Internal Field Name) ─────────────────────────────
  FIELD_MAP: {
    "id": "id",
    "created_time": "created_time",
    "ad_id": "ad_id",
    "ad_name": "ad_name",
    "adset_id": "adset_id",
    "adset_name": "adset_name",
    "campaign_id": "campaign_id",
    "campaign_name": "campaign_name",
    "form_id": "form_id",
    "form_name": "form_name",
    "is_organic": "is_organic",
    "platform": "platform",
    "full_name": "full_name",
    "phone_number": "phone",           // Important: Map to "phone"
    "phone": "phone",
    "city": "city",
    "state": "state",
    "education_level": "education_level",
    "lead_status": "lead_status"
  },

  // ─── Status Columns ───────────────────────────────────────────────────────
  COL_API: "API_Synced",      // Interakt CRM tracking (/track/users/)
  COL_SLACK: "Slack_Sent",      // Slack notification
  COL_WHATSAPP: "WA_Sent",         // ← NEW: WhatsApp message status (/message/)

  // ─── Other Settings ───────────────────────────────────────────────────────
  MAX_RETRIES: 1,
  RETRY_BASE_MS: 1000,

  MASTER_LOG: "MasterLog",
  ERROR_LOG: "Error_Log",

  SKIP_SHEETS: ["MasterLog", "Error_Log"],

  FALLBACK_INTERVAL_MIN: 5,
};