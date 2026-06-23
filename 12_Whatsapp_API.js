// ============================================================
// 12_Whatsapp_API.gs
// Sends WhatsApp template messages via Interakt /message/ API
// Companion to 6_API.gs (which handles CRM user tracking)
// ============================================================

function cleanPhoneNumber(rawPhone) {
    let phone = String(rawPhone || "").trim();
    AppLogger.info("cleanPhoneNumber", `Raw Phone: ${phone}`);

    phone = phone.replace(/^p:\+?/, "")
        .replace(/^\+?91/, "")
        .replace(/[^0-9]/g, "");

    if (phone.length > 10) phone = phone.slice(-10);

    AppLogger.info("cleanPhoneNumber", `Cleaned Phone: ${phone || "(EMPTY)"}`);
    return phone;
}


function sendWhatsAppMessage(lead) {
    const config = CONFIG;                           // ← was getConfig(), CONFIG is the global constant

    // ── Phone cleaning ──────────────────────────────────────────
    const cleanedPhone = cleanPhoneNumber(lead.phone);

    if (cleanedPhone.length !== 10) {
        const msg = `Skipping send — invalid phone after cleaning: "${cleanedPhone}"`;
        AppLogger.warn("sendWhatsAppMessage", msg, { lead });
        return false;                                  // ← return false so _execute counts as failed
    }

    const fullPhoneNumber = "91" + cleanedPhone;

    // ── Build payload ────────────────────────────────────────────
    const templateData = buildTemplatePayload(lead);

    const payload = {
        userId: lead.userId || "",
        fullPhoneNumber: fullPhoneNumber,
        callbackData: "lead_welcome_" + cleanedPhone,
        type: "Template",
        ...templateData,                               // spreads template_category + template to root level
    };

    AppLogger.info("sendWhatsAppMessage", `Sending to ${fullPhoneNumber}`, { payload: JSON.stringify(payload) });

    // ── HTTP request ─────────────────────────────────────────────
    const options = {
        method: "post",
        contentType: "application/json",
        headers: {
            Authorization: "Basic " + config.INTERAKT_API_KEY,
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
    };

    let response, responseCode, responseBody;

    try {
        response = UrlFetchApp.fetch(config.INTERAKT_WHATSAPP_URL, options);
        responseCode = response.getResponseCode();
        responseBody = response.getContentText();
    } catch (e) {
        AppLogger.error("sendWhatsAppMessage", e, { fullPhoneNumber });
        throw e;                                       // ← rethrow so _execute catches and retries
    }

    // ── Log outcome ───────────────────────────────────────────────
    if (responseCode === 200 || responseCode === 201) {
        AppLogger.info("sendWhatsAppMessage", `✓ Sent to ${fullPhoneNumber} | HTTP ${responseCode}`);
        return true;                                   // ← _execute checks for truthy return
    } else {
        let parsedError = responseBody;
        try {
            const j = JSON.parse(responseBody);
            if (j.message) parsedError = j.message;
            else if (j.error) parsedError = JSON.stringify(j.error);
        } catch(e) {}

        const failMsg = `HTTP ${responseCode}: ${parsedError}`;
        AppLogger.warn("sendWhatsAppMessage", `Failed for ${fullPhoneNumber}`, { error: failMsg });
        throw new Error(failMsg);                      // ← throw so _execute catches and retries
    }
}


function sendWhatsAppBatch(leads) {
    const summary = { sent: 0, skipped: 0, failed: 0 };

    leads.forEach((lead, index) => {
        AppLogger.info("sendWhatsAppBatch", `Processing lead ${index + 1}/${leads.length}`, { name: lead.name || "(no name)" });

        try {
            const result = sendWhatsAppMessage(lead);
            if (result) summary.sent++;
            else summary.skipped++;
        } catch (e) {
            summary.failed++;
        }

        Utilities.sleep(300);
    });

    AppLogger.info("sendWhatsAppBatch", `Batch done`, summary);
    return summary;
}