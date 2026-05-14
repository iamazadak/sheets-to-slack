from fastapi import FastAPI, Request
from pydantic import BaseModel
from typing import List, Optional, Any, Dict
from datetime import datetime
import uvicorn
import json

app = FastAPI(title="Meta-to-Interakt Lead API")

# ====================== DATA MODELS ======================

class LeadData(BaseModel):
    id: Optional[str] = None
    created_time: Optional[str] = None
    
    ad_id: Optional[str] = None
    ad_name: Optional[str] = None
    adset_id: Optional[str] = None
    adset_name: Optional[str] = None
    campaign_id: Optional[str] = None
    campaign_name: Optional[str] = None
    form_id: Optional[str] = None
    form_name: Optional[str] = None

    is_organic: Optional[bool] = False
    platform: Optional[str] = None

    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    date_of_birth: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    education_level: Optional[str] = None
    lead_status: Optional[str] = None

    _raw: Optional[List[Any]] = None


class IncomingPayload(BaseModel):
    source: Optional[str] = None
    row: Optional[int] = None
    sent_at: Optional[str] = None
    lead: Optional[LeadData] = None

    # Fallback fields
    id: Optional[str] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None


# In-memory storage
leads_db: List[Dict] = []


@app.post("/api/leads")
async def receive_lead(request: Request):
    try:
        # Get raw body for debugging
        raw_body = await request.json()
        print("🔍 RAW PAYLOAD RECEIVED:")
        print(json.dumps(raw_body, indent=2, ensure_ascii=False))

        # Parse using Pydantic
        payload = IncomingPayload(**raw_body)

        # Determine lead object
        if payload.lead:
            lead = payload.lead
            print("📦 Using nested 'lead' object")
        else:
            lead = payload
            print("📦 Using flat/root level fields")

        # === SMART FALLBACK USING _raw ===
        if lead._raw and len(lead._raw) >= 18:
            raw = lead._raw
            print("🔄 Applying _raw fallback mapping")
            
            # Update lead fields from _raw array if they are empty
            if not lead.id:              lead.id = str(raw[0]) if len(raw) > 0 else None
            if not lead.created_time:    lead.created_time = str(raw[1]) if len(raw) > 1 else None
            if not lead.ad_id:           lead.ad_id = str(raw[2]) if len(raw) > 2 else None
            if not lead.ad_name:         lead.ad_name = str(raw[3]) if len(raw) > 3 else None
            if not lead.adset_id:        lead.adset_id = str(raw[4]) if len(raw) > 4 else None
            if not lead.adset_name:      lead.adset_name = str(raw[5]) if len(raw) > 5 else None
            if not lead.campaign_id:     lead.campaign_id = str(raw[6]) if len(raw) > 6 else None
            if not lead.campaign_name:   lead.campaign_name = str(raw[7]) if len(raw) > 7 else None
            if not lead.form_id:         lead.form_id = str(raw[8]) if len(raw) > 8 else None
            if not lead.form_name:       lead.form_name = str(raw[9]) if len(raw) > 9 else None
            
            if not lead.platform:        lead.platform = str(raw[11]) if len(raw) > 11 else None
            if not lead.full_name:       lead.full_name = str(raw[12]) if len(raw) > 12 else None
            if not lead.phone:           lead.phone = str(raw[13]) if len(raw) > 13 else None
            if not lead.date_of_birth:   lead.date_of_birth = str(raw[14]) if len(raw) > 14 else None
            if not lead.city:            lead.city = str(raw[15]) if len(raw) > 15 else None
            if not lead.state:           lead.state = str(raw[16]) if len(raw) > 16 else None
            if not lead.education_level: lead.education_level = str(raw[17]) if len(raw) > 17 else None
            if not lead.lead_status:     lead.lead_status = str(raw[18]) if len(raw) > 18 else "CREATED"

            # Handle is_organic
            if raw[10] and str(raw[10]).lower() in ['true', '1', 'yes']:
                lead.is_organic = True

        lead_record = {
            "db_id": len(leads_db) + 1,
            "received_at": datetime.utcnow().isoformat(),
            "source": payload.source,
            "row": payload.row,
            "sent_at": payload.sent_at,
            **lead.dict(exclude_unset=True, exclude={"_raw"})
        }

        leads_db.append(lead_record)

        print(f"✅ Lead Saved Successfully | Row: {payload.row} | "
              f"Name: {lead.full_name} | Phone: {lead.phone}")

        return {
            "status": "success",
            "message": "Lead received successfully",
            "lead_id": lead_record["db_id"],
            "facebook_id": lead.id
        }

    except Exception as e:
        print(f"❌ Error processing lead: {e}")
        return {"status": "error", "message": str(e)}, 400


# ====================== GET ENDPOINTS ======================

@app.get("/api/leads/latest")
async def get_latest_lead():
    if not leads_db:
        return {"status": "empty", "message": "No leads received yet"}
    
    latest = leads_db[-1]
    return {
        "status": "success", 
        "lead": latest,
        "total_leads": len(leads_db)
    }


@app.get("/api/leads")
async def get_all_leads():
    return {"total": len(leads_db), "leads": leads_db}


@app.get("/api/health")
async def get_health():
    return {"status": "healthy", "total_leads": len(leads_db)}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)