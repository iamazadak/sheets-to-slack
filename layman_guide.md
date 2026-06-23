# Meta-to-Interakt Lead Automation: Layman's Guide

This document explains how our lead management system works in simple terms. It's designed to ensure no potential customer (lead) is ever missed, that our team is notified instantly, and that the lead receives an immediate WhatsApp response.

## 🌟 Overview
When a potential customer fills out a form on Facebook or Instagram, their information is sent to our Google Spreadsheet. Our system then automatically "wakes up," picks up that information, saves it to our Interakt CRM, sends a WhatsApp message to the customer, and sends an alert to our team on Slack.

---

## 🛠️ How It Works (The Flow)

### 1. Simple Flowchart
```mermaid
graph TD
    A[Customer fills Meta Lead Form] --> B[Lead data enters Google Sheet]
    B --> C{System detects new row}
    C --> D[Send info to Interakt CRM]
    C --> E[Send Alert to Slack Channel]
    C --> I[Send WhatsApp Message via Interakt]
    D --> F[Update Sheet: Sync OK]
    E --> G[Update Sheet: Slack Sent]
    I --> J[Update Sheet: WA Sent]
    F --> H[Lead is Ready for Sales Team]
    G --> H
    J --> H
```

### 2. System Diagram (Our Tools)
```mermaid
graph LR
    subgraph "Social Media"
        Meta[Facebook / Instagram Ads]
    end

    subgraph "Tracking & Storage"
        Sheet[Google Spreadsheet]
        Database[Interakt CRM]
    end

    subgraph "Communication"
        Slack[Slack Notifications]
        WA[WhatsApp to Lead]
    end

    Meta -- "New Lead" --> Sheet
    Sheet -- "Automated Sync" --> Database
    Sheet -- "Instant Alert" --> Slack
    Sheet -- "Welcome Message" --> WA
```

---

## ⏱️ The Lead Journey (Sequence)
This shows the step-by-step timeline from when a customer clicks to when we see it.

```mermaid
sequenceDiagram
    participant C as Customer
    participant M as Meta (Facebook)
    participant S as Google Sheet
    participant A as Automation System
    participant T as Sales Team (Slack)

    C->>M: Fills out Lead Form
    M->>S: Adds data to a new row
    S->>A: "Hey, I have a new lead!"
    A->>A: Checks data & prepares it
    par Syncing
        A->>A: Saves to Interakt CRM
    and Notifying Team
        A->>T: Sends 🔔 Alert to Slack
    and Engaging Customer
        A->>C: Sends 💬 WhatsApp Welcome Message
    end
    A->>S: Marks row as "Done"
```

---

## 📋 Project Roadmap (Work Breakdown Structure)
What we did to build this system.

```mermaid
mindmap
  root((Lead Automation))
    Setup
      Create Spreadsheet
      Configure Slack Channel
      Configure Interakt API
    Automation
      Real-time detection
      Auto-formatting data
      Instant WhatsApp Message
      Instant Notifications
    Reliability
      Retry if internet fails
      Error Logging
      Daily Safety Checks
    Monitoring
      Success Dashboards
      Error Alerts
```

---

## 🚀 Benefits
- **Speed**: Leads are delivered in seconds, not hours. They also receive an instant WhatsApp message.
- **Accuracy**: No manual data entry; no human errors.
- **Reliability**: If the system fails temporarily, it tries again automatically.
- **Transparency**: Anyone can check the Spreadsheet to see the status of any lead.
