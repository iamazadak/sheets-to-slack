# Meta-to-Interakt Lead Automation

An enterprise-grade automation pipeline that synchronizes Meta (Facebook/Instagram) Lead Ads data with a central FastAPI backend and provides real-time Slack notifications.

## 🚀 Overview

This project automates the journey of a lead from the moment they submit a form on social media to being recorded in a central database and alerted to the sales team. It uses **Google Apps Script (GAS)** as a middleware orchestrator and **FastAPI** for data ingestion.

### Key Features
- **Real-time Sync**: Uses `onChange` triggers to process leads seconds after they enter the spreadsheet.
- **Fail-safe Daemon**: A time-based fallback trigger ensures no leads are missed during Google service outages or lock contention.
- **Reliability Engine**: 
  - **Exponential Backoff**: Automatically retries failed API/Slack calls.
  - **Dead Letter Queue (DLQ)**: Persists failed rows for automated re-processing.
- **Audit Trail**: Dedicated "Master Log" and "Error Log" sheets for monitoring system health.
- **Slack Block Kit**: Rich, formatted notifications including campaign details and lead metadata.

---

## 📂 Project Structure

### Google Apps Script (.gs)
- `1_Config.gs`: Central configuration for API endpoints, Slack webhooks, and retry settings.
- `2_Logger.gs`: Structured logging (Stackdriver + Spreadsheet audit trail).
- `3_Initialization.gs`: Sheet bootstrapping and status column management.
- `4_Processing.gs`: Header-aware new-row detection logic.
- `5_LeadProcessor.gs`: Core execution engine with retry logic and DLQ management.
- `6_API.gs`: Data mapping and transmission to the FastAPI backend.
- `7_Slack.gs`: Formats and sends Slack Block Kit notifications.
- `8_Trigger.gs`: Orchestrates event-driven and time-driven execution with race-condition protection.
- `9_Setup.gs`: Idempotent one-time setup utility.

### Python Backend (.py)
- `11_FlaskAPI.py`: A FastAPI-based lead receiver with Pydantic validation and smart mapping for Facebook's raw webhook payloads.

---

## 🛠️ Setup Instructions

### 1. Google Sheets & Apps Script
1. Open your Google Sheet.
2. Go to **Extensions > Apps Script**.
3. Copy all `.gs` files into the editor.
4. Update `1_Config.gs` with your:
   - `API_URL` (URL of your deployed FastAPI).
   - `SLACK_WEBHOOK` (Your Slack App Webhook URL).
5. Run the `Setup.run()` function in the `9_Setup.gs` file. This will:
   - Validate your configuration.
   - Install the necessary `onChange` and `onTimeBased` triggers.
   - Initialize all existing tabs with status columns.

### 2. FastAPI Backend
1. Ensure Python 3.8+ is installed.
2. Install dependencies:
   ```bash
   pip install fastapi uvicorn pydantic
   ```
3. Run the server:
   ```bash
   python 11_FlaskAPI.py
   ```
   *Note: For production, use a process manager like Gunicorn or deploy via Docker.*

---

## 📊 Monitoring & Maintenance

- **Status Columns**: Every row in the Google Sheet will have an `API_Synced` and `Slack_Sent` status.
- **Master Log**: Check the `MasterLog` sheet for a history of all processed leads.
- **Error Log**: Check the `Error_Log` sheet for detailed stack traces of any failures.
- **DLQ**: If a lead fails multiple times, it is stored in the script's internal storage (`PropertiesService`) and retried automatically every few minutes.

---

## 📄 Documentation
Detailed guides are available for different stakeholders:
- [Layman's Guide](./Layman_Guide.md): Non-technical overview of the lead journey.
- [Engineering Architecture](./engineer_guide.md): Deep dive into the technical design and logic flow.
