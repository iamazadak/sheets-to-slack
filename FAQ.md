# Frequently Asked Questions (FAQ)

This document consolidates important questions, edge-cases, and explanations regarding the Meta-to-Interakt Lead Pipeline.

## 1. How many sheets can the system handle in a single spreadsheet?
Theoretically, the script can handle **thousands of sheets**, but practically, the limit is bound by Google Apps Script's execution time limits rather than storage limits.
- **Storage:** The system tracks each sheet by storing its pointer (`lastRow`) in the `PropertiesService`. Each sheet requires very little storage (less than 50 bytes). Since Google allows up to 500 KB, you could easily track 10,000+ sheets without running out of memory.
- **Execution Time:** Google Apps Script has a strict 6-minute execution limit. The 5-minute time-based fallback trigger scans *every* sheet using `sheet.getLastRow()`. While evaluating a single sheet is fast (~50-100ms), doing this across thousands of sheets would eat up the execution quota. 
*Recommendation:* Keep active sheets under 200, or add older sheets to the `SKIP_SHEETS` array in `1_Config.js` to ensure the background sweeps run blazingly fast.

## 2. How does the system handle `prevLast` vs. `currentLast` row pointers? Won't there be collisions?
There will be **no collisions**, and it is mathematically guaranteed by the architecture.
- **The Global Mutex Lock (`LockService.getScriptLock()`):** Only one instance of the script can run at a single time across the entire Google Workspace project. The sequence of reading `prevLast`, evaluating `currentLast`, processing rows, and updating `prevLast` is an atomic operation.
- **Fast Follows:** If two leads are inserted at the exact same millisecond, Trigger A gets the lock and processes both rows. Trigger B gets the lock after, sees there are no new rows left to process, and exits instantly.
- **Timeouts:** If a trigger times out waiting for the lock, it exits cleanly. The 5-minute fallback daemon will wake up later, acquire the lock, and seamlessly process any missed rows.
- **Independent Pointers:** Pointers are stored per sheet ID (`lastRow_${sheetId}`), so multiple sheets being inserted into simultaneously will never overwrite each other's pointers.

## 3. What if a row is skipped and its status columns (`API_Synced`, etc.) are left blank?
Because of the lock, a *collision* will never cause a row to be skipped. However, rows can be left blank due to human interference (e.g., manually inserting a row in the *middle* of the sheet) or if a Google Sheets write limit is hit after processing.

**Solution:** 
We introduced the `manualSweepBlanks()` function in `10_Code.js`. If you ever suspect a row was skipped, run this function. It scans your entire spreadsheet, finds any rows that have data but blank status columns, processes them, and writes the correct `TRUE`/`FALSE` statuses.

## 4. What do all the functions in `10_Code.js` do?
`10_Code.js` acts as the control panel for your entire system:

**Automated Triggers (Background Tasks):**
- `onChange(e)`: The real-time engine that fires instantly when a new lead drops in.
- `onTimeBased()`: The 5-minute safety net that sweeps all sheets for missed rows.

**Setup & Admin:**
- `setupTriggersAndInitialize()`: "One-Click Install" to create triggers and add status columns.
- `manualResetSheet()`: Resets the `lastRow` pointer of a specific sheet to a target row you define (e.g., tell the system to start processing from row 100 onwards).

**Emergency Manual Overrides:**
- `manualRescan()`: Forces a full scan of all sheets from their current pointers.
- `manualDrainDLQ()`: Instantly retries all failed leads sitting in the Dead Letter Queue.
- `manualSweepBlanks()`: Scans the entire sheet for rows with completely blank status columns and processes them.
- `manualRetryFailedRows()`: Scans the sheet for any row with a `FALSE` status and selectively retries only the failed components (API, Slack, or WhatsApp).

**Diagnostics:**
- `runDiagnostics()`: Prints a comprehensive health report of the system.

**Internal Helpers:**
- `_getUiSafe()` & `_alertSafe()`: Helpers to ensure popups only show if a human is clicking the button, preventing crashes during background trigger runs.

## 5. If `manualResetSheet` allows me to change the `lastRow` pointer to any row, won't that break the existing `prevLast` & `currentLast` math?
No, it perfectly integrates with the existing logic! 
Your existing code reads the `lastRow` property and assigns it to `prevLast`. If you manually reset the pointer to `100`, the next trigger will see `prevLast = 100`. It calculates `currentLast` normally, subtracts `prevLast`, and starts processing any rows starting from `101`.
If you accidentally set the pointer *higher* than the actual number of rows (e.g., target row 100, but the sheet only has 50 rows), the script's safety check (`if (currentLast <= prevLast) return;`) prevents it from crashing. It simply waits until the sheet hits row 101 to resume processing naturally.

## 6. What if the Dead Letter Queue (DLQ) skips a failed row due to storage limits? How can I manually retry `FALSE` rows?
The `PropertiesService` maxes out at 500 KB, so a massive extended outage could theoretically overflow the DLQ. 
**Solution:**
We introduced `manualRetryFailedRows()` in `10_Code.js`. This function scans the spreadsheet directly (bypassing the DLQ memory entirely) for any row where `API_Synced`, `Slack_Sent`, or `WA_Sent` is `FALSE`. It selectively retries *only* the specific integration that failed, ensuring you don't send duplicate messages for the components that already succeeded.

## 7. Are the `API_Synced`, `Slack_Sent`, and `WA_Sent` columns interdependent?
**Yes.** The system enforces a strict dependency chain:
1. The lead **must** be successfully sent to Interakt CRM (`API_Synced`) first.
2. Only if `API_Synced` is `TRUE`, will the system attempt to send the Slack alert and the WhatsApp message.
3. If `API_Synced` fails (or fails again during a retry script), the system forces both `Slack_Sent` and `WA_Sent` to be `FALSE` immediately. This prevents your team from getting Slack alerts, or leads receiving WhatsApp messages, for people who were never actually added to your central CRM database.
