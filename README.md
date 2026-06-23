# Meta-to-Interakt Lead Automation

An enterprise-grade automation pipeline that synchronizes Meta (Facebook/Instagram) Lead Ads data with Interakt CRM, sends automated WhatsApp template messages, and provides real-time Slack notifications.

## 🚀 Overview

This project automates the journey of a lead from the moment they submit a form on social media to being recorded in Interakt CRM, receiving a WhatsApp welcome message, and alerting the sales team. It uses **Google Apps Script (GAS)** as a middleware orchestrator to process Google Sheets data and make direct API calls to Interakt and Slack.

### Key Features
- **Real-time Sync**: Uses `onChange` triggers to process leads seconds after they enter the spreadsheet.
- **Fail-safe Daemon**: A time-based fallback trigger ensures no leads are missed during Google service outages or lock contention.
- **WhatsApp Integration**: Sends customized WhatsApp template messages directly via Interakt API.
- **Reliability Engine**: 
  - **Exponential Backoff**: Automatically retries failed API, WhatsApp, or Slack calls.
  - **Dead Letter Queue (DLQ)**: Persists failed rows for automated re-processing.
- **Audit Trail**: Dedicated "Master Log" and "Error Log" sheets for monitoring system health.
- **Slack Block Kit**: Rich, formatted notifications including campaign details and lead metadata.

---

## 📂 Project Structure

### Google Apps Script (.js)
- `1_Config.js`: Central configuration for API endpoints, API keys, Slack webhooks, and retry settings.
- `2_Logger.js`: Structured logging (Stackdriver + Spreadsheet audit trail).
- `3_Initialization.js`: Sheet bootstrapping and status column management.
- `4_Processing.js`: Header-aware new-row detection logic.
- `5_LeadProcessor.js`: Core execution engine with retry logic and DLQ management.
- `6_API.js`: Data mapping and transmission to Interakt CRM.
- `7_Slack.js`: Formats and sends Slack Block Kit notifications.
- `8_Trigger.js`: Orchestrates event-driven and time-driven execution with race-condition protection.
- `9_Setup.js`: Idempotent one-time setup utility.
- `10_Code.js`: Entry points for triggers and manual operations.
- `11_Testrun.js`: Manual test runner scripts.
- `12_Whatsapp_API.js`: WhatsApp message sending via Interakt API.
- `13_Message_Template.js`: Defines and formats WhatsApp message templates.

*(Note: Legacy Python backend `11_FlaskAPI.py` is no longer required as GAS calls Interakt directly.)*

---

## 🛠️ Setup Instructions

### Google Sheets & Apps Script
1. Open your Google Sheet.
2. Go to **Extensions > Apps Script**.
3. Push or upload all `.js` files into the editor.
4. Update `1_Config.js` with your:
   - `INTERAKT_API_KEY`
   - `INTERAKT_API_URL` and `INTERAKT_WHATSAPP_URL`
   - `SLACK_WEBHOOK`
5. Run the `setupTriggersAndInitialize()` function in `10_Code.js`. This will:
   - Validate your configuration.
   - Install the necessary `onChange` and `onTimeBased` triggers.
   - Initialize all existing tabs with status columns.

---

## 📊 Monitoring & Maintenance

- **Status Columns**: Every row in the Google Sheet will have an `API_Synced`, `Slack_Sent`, and `WA_Sent` status.
- **Master Log**: Check the `MasterLog` sheet for a history of all processed leads.
- **Error Log**: Check the `Error_Log` sheet for detailed stack traces of any failures.
- **DLQ**: If a lead fails multiple times, it is stored in the script's internal storage (`PropertiesService`) and retried automatically every few minutes.

---

## 📄 Documentation
Detailed guides are available for different stakeholders:
- [Layman's Guide](./layman_guide.md): Non-technical overview of the lead journey.
- [Engineering Architecture](./engineer_guide.md): Deep dive into the technical design and logic flow.
