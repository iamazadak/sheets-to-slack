// ============================================================
// 13_Message_Template.gs
// Defines WhatsApp message templates sent via 12_Whatsapp_API.gs
//
// HOW TO USE:
//   1. Create your template in the Interakt dashboard first.
//   2. Copy the exact template name into WHATSAPP_TEMPLATES below.
//   3. Map your lead fields to the template's variable placeholders.
//
// ── HOW TO SWITCH TEMPLATES ───────────────────────────────────
// To switch which template gets sent to new leads:
//   1. Add the new template name to WHATSAPP_TEMPLATES below.
//   2. Add a new case block in buildTemplatePayload() for it.
//   3. Change the ACTIVE_TEMPLATE constant to your new key.
//
// That's it — one line change to go live with a different template.
// ─────────────────────────────────────────────────────────────
//
// Interakt template payload reference:
// https://documenter.getpostman.com/view/14760594/2sA2r7zibM
// ============================================================


// ── Active template selector ──────────────────────────────────
// ↓↓↓ CHANGE THIS ONE LINE TO SWITCH TEMPLATES ↓↓↓
const ACTIVE_TEMPLATE = "LEAD_WELCOME_V00";
// ↑↑↑ Options: "LEAD_WELCOME_V00", "NAPS_OPPORTUNITY" ↑↑↑


// ── Template registry ─────────────────────────────────────────
// Add new templates here as your campaigns grow.
// Each key is a logical label used in your code;
// the value is the exact name registered in Interakt.
const WHATSAPP_TEMPLATES = {
    LEAD_WELCOME_V00: "welcome_message_v00_1q",            // Marketing | English | Image header + CTA button
    NAPS_OPPORTUNITY: "naps_opporunity_19_jun_2026",    // Marketing | English | Image header + Interested/Not Interested buttons
};


/**
 * Builds the top-level template fields for the Interakt /v1/public/message/ payload.
 * Returns an object that is spread directly into the root payload (not nested in `data`).
 *
 * Called by sendWhatsAppMessage() in 12_Whatsapp_API.gs.
 *
 * @param {Object} lead           - Lead object from 5_LeadProcessor.gs
 * @param {string} [templateKey]  - Overrides ACTIVE_TEMPLATE if provided
 * @returns {{ template_category: string, template: Object }}
 */
function buildTemplatePayload(lead, templateKey) {
    templateKey = templateKey || ACTIVE_TEMPLATE;

    const templateName = WHATSAPP_TEMPLATES[templateKey];
    if (!templateName) {
        throw new Error(`[Template] Unknown templateKey: "${templateKey}". Add it to WHATSAPP_TEMPLATES.`);
    }

    Logger.log(`[Template] Building payload for template: "${templateName}" | Lead: ${lead.name || "(no name)"}`);

    switch (templateKey) {

        // ── welcome_message_v00 ─────────────────────────────────────
        // Category: Marketing | Language: English
        // Header:   Lernern logo image (static)
        // Body:     Hardcoded Hindi text — no {{variables}}
        // Button:   "CLICK TO CONTINUE" — CTA at index 1
        case "LEAD_WELCOME_V00":
            return {
                template_category: "marketing",
                template: {
                    name: templateName,
                    languageCode: "en",
                    headerValues: ["https://media.licdn.com/dms/image/v2/C4D16AQEBcUt85BE3Yg/profile-displaybackgroundimage-shrink_200_800/profile-displaybackgroundimage-shrink_200_800/0/1628322082432?e=2147483647&v=beta&t=r_8OCrStnqh3VqOtSFOCyTDzefjJ7KlTf9Md5RQFmmM"],
                    bodyValues: [],
                    buttonValues: {
                        "1": ["CLICK TO CONTINUE"],
                    },
                },
            };

        // ── naps_opporunity_19_jun_2026 ─────────────────────────────
        // Category: Marketing | Language: English
        // Header:   Lernern logo image (static)
        // Body:     Hardcoded English text — no {{variables}}
        // Buttons:  "Interested" (index 1), "Not Interested" (index 2) — quick reply
        case "NAPS_OPPORTUNITY":
            return {
                template_category: "marketing",
                template: {
                    name: templateName,
                    languageCode: "en",
                    headerValues: ["https://media.licdn.com/dms/image/v2/C4D16AQEBcUt85BE3Yg/profile-displaybackgroundimage-shrink_200_800/profile-displaybackgroundimage-shrink_200_800/0/1628322082432?e=2147483647&v=beta&t=r_8OCrStnqh3VqOtSFOCyTDzefjJ7KlTf9Md5RQFmmM"],
                    bodyValues: []
                },
            };

        default:
            throw new Error(`[Template] No payload builder defined for templateKey: "${templateKey}"`);
    }
}


/**
 * Sanitizes a string for safe use inside a WhatsApp template variable.
 * Trims whitespace, collapses inner spaces, and falls back to a placeholder.
 *
 * @param {string} value    - Raw value (e.g. lead.name)
 * @param {string} fallback - Used when value is empty (default: "there")
 * @returns {string}
 */
function sanitizeTemplateVar(value, fallback) {
    fallback = fallback || "there";
    const cleaned = String(value || "").trim().replace(/\s+/g, " ");
    return cleaned.length > 0 ? cleaned : fallback;
}