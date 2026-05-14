// config.gs — Single source of truth. Only file you need to edit.
const CONFIG = {

  // ─── REQUIRED: Update before first run ──────────────────────────────────────
  API_URL:       "",
  SLACK_WEBHOOK: "",

  // ─── FIELD MAP ───────────────────────────────────────────────────────────────
  //
  // Left  = EXACT column header from your sheet row 1 (case-sensitive)
  // Right = field name sent to the API and shown in Slack
  //
  // These map directly to your Facebook Lead Ads fields.
  // If any sheet header is spelled differently, update the left side only.
  FIELD_MAP: {
    "id":              "id",
    "created_time":    "created_time",
    "ad_id":           "ad_id",
    "ad_name":         "ad_name",
    "adset_id":        "adset_id",
    "adset_name":      "adset_name",
    "campaign_id":     "campaign_id",
    "campaign_name":   "campaign_name",
    "form_id":         "form_id",
    "form_name":       "form_name",
    "is_organic":      "is_organic",
    "platform":        "platform",
    "full_name":       "full_name",
    "phone":           "phone",
    "date_of_birth":   "date_of_birth",
    "city":            "city",
    "state":           "state",
    "education_level": "education_level",
    "lead_status":     "lead_status",
  },

  // ─── Status column headers ───────────────────────────────────────────────────
  // These are added automatically to each sheet tab. Do not rename.
  COL_API:   "API_Synced",
  COL_SLACK: "Slack_Sent",

  // ─── Retry config ────────────────────────────────────────────────────────────
  MAX_RETRIES:   3,      // Total attempts per action before giving up
  RETRY_BASE_MS: 1000,   // Base delay in ms — doubles each attempt (1s → 2s → 4s)

  // ─── Log sheet names ─────────────────────────────────────────────────────────
  MASTER_LOG: "MasterLog",
  ERROR_LOG:  "Error_Log",

  // ─── System sheets — never process these as lead sources ─────────────────────
  SKIP_SHEETS: ["MasterLog", "Error_Log"],

  // ─── Dead letter queue key ───────────────────────────────────────────────────
  DLQ_KEY: "dead_letter_queue",

  // ─── Time-based fallback trigger interval (minutes) ──────────────────────────
  FALLBACK_INTERVAL_MIN: 5,
};
