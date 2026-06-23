# Standard Operating Procedure (SOP) - Meta to Interakt Lead Flow

This document outlines the standard operating procedures for managing, maintaining, and troubleshooting the Meta to Interakt Lead Pipeline. It incorporates the latest developments, including the new manual override tools and strict dependency logic.

---

## 1. Daily System Monitoring
While the system is fully automated, it is highly recommended to perform a daily check on the system's health.

### Step 1: Check the MasterLog
- Open the Google Spreadsheet.
- Navigate to the **`MasterLog`** tab.
- Verify that new leads are coming in and that the `API`, `Slack`, and `WhatsApp` columns generally show `OK`.

### Step 2: Check the Error_Log
- Navigate to the **`Error_Log`** tab.
- Look for any recent entries. 
- Thanks to recent logging upgrades, the `Message` and `Context` columns will show crystal-clear, human-readable errors directly from Interakt (e.g., `"HTTP 400: Template name does not exist"` or `"Media Url is missing"`).

---

## 2. Troubleshooting & Manual Overrides

If you notice skipped rows, failed syncs, or human errors, use the custom-built manual override functions in `10_Code.js`.

### Scenario A: Rows were left completely blank (Skipped Leads)
**Cause:** A team member manually inserted a row in the middle of the sheet, or a Google Sheets write limit occurred, leaving the `API_Synced`, `Slack_Sent`, and `WA_Sent` columns entirely blank.
**Solution:**
1. Open the Apps Script Editor (`Extensions` > `Apps Script`).
2. Open **`10_Code.js`**.
3. Select **`manualSweepBlanks`** from the function dropdown and click **Run**.
4. The script will safely scan the entire sheet, find the blank rows, process them, and log the results without duplicating existing true/false rows.

### Scenario B: Massive Outage / Multiple `FALSE` Rows
**Cause:** The Interakt API went down, or your API key expired, resulting in many rows being marked as `FALSE`. The Dead Letter Queue (DLQ) might overflow if there are too many failed rows.
**Solution:**
1. Fix the underlying issue (e.g., update the API key in `1_Config.js`).
2. Open **`10_Code.js`** and run **`manualRetryFailedRows`**.
3. *Note on Dependency Chain:* This script is smart. It enforces the strict dependency rule: **API must succeed before Slack or WhatsApp are attempted.** If the API sync fails again during the retry, it will securely block Slack and WA from firing, preventing ghost alerts. It will also only retry the *specific* component that failed (e.g., if API succeeded but WA failed, it will only retry WA).

### Scenario C: You need to re-process an entire sheet or start from a specific row
**Cause:** You changed a campaign and want the script to re-evaluate leads starting from row 150.
**Solution:**
1. Open **`10_Code.js`** and run **`manualResetSheet`**.
2. A popup will ask for the **Sheet Name**.
3. A second popup will ask for the **Target Row**. If you want it to process everything from row 151 onwards, enter `150`. The system will seamlessly resume its math from that new bookmark.

---

## 3. Managing WhatsApp Templates (`13_Message_Template.js`)

Whenever you create a new WhatsApp Template in Interakt and want to use it in this pipeline, follow these strict rules to avoid API rejections:

### 1. Update the Registry
Add your exact template name from Interakt to the `WHATSAPP_TEMPLATES` object. Watch out for typos! If Interakt has a typo (like `opporunity`), your code must match it exactly.

### 2. Header Media
If your template was approved with an **Image or Document Header**, Interakt strictly requires you to pass the URL of that media when sending the message.
- Ensure `headerValues: ["https://your-public-image-url.com/image.png"]` is filled out in your payload.

### 3. Quick Reply Buttons
If your template uses standard **Quick Reply buttons** (e.g., "Interested" / "Not Interested"), **DO NOT** include the `buttonValues` object in your payload. Passing variables to standard quick replies will trigger a `400 Bad Request` from Interakt. Only use `buttonValues` for dynamic URL buttons.

### 4. Switch the Active Template
To make your new template live, update line 26:
`const ACTIVE_TEMPLATE = "YOUR_NEW_TEMPLATE_KEY";`

---

## 4. Run Diagnostics
If the system ever feels stuck or you aren't sure what sheet it is currently reading from:
1. Open **`10_Code.js`**.
2. Run **`runDiagnostics`**.
3. Check the `Executions` tab in Apps Script to see a complete printout of your active triggers, DLQ size, and the exact row pointer for every single sheet in your workspace.
