# Technical Architecture: Meta-to-Interakt Lead Pipeline

This document provides a deep dive into the engineering design, data flow, and error-handling strategies of the Meta Lead Ads integration.

## 🏗️ System Architecture
The system is built as a distributed event-driven pipeline utilizing Google Apps Script (GAS) as an orchestrator to sync Meta Lead Ads with Interakt CRM, send WhatsApp templates, and alert Slack.

### High-Level Component Diagram
```mermaid
graph TD
    subgraph "External Sources"
        Meta[Meta Lead Ads Webhook]
    end

    subgraph "Data Layer (Google Workspace)"
        SS[Google Spreadsheet]
        Props[PropertiesService / Cache]
        Logs[Master/Error Log Sheets]
    end

    subgraph "Logic Layer (Google Apps Script)"
        Triggers[onChange / onTimeBased Triggers]
        Proc[Processing Engine]
        LP[Lead Processor]
        API_G[Interakt CRM Wrapper]
        WA_G[WhatsApp Wrapper]
        Slack_G[Slack Wrapper]
    end

    subgraph "Service Layer"
        I_CRM[Interakt CRM API]
        I_WA[Interakt WhatsApp API]
        S_API[Slack Webhook API]
    end

    Meta -- "HTTP POST" --> SS
    Triggers -- "Fire Event" --> Proc
    Proc -- "Scan Rows" --> LP
    LP -- "Exponential Backoff" --> API_G
    LP -- "Exponential Backoff" --> WA_G
    LP -- "Exponential Backoff" --> Slack_G
    API_G -- "REST POST" --> I_CRM
    WA_G -- "REST POST" --> I_WA
    Slack_G -- "Block Kit" --> S_API
    LP -- "Audit Trail" --> Logs
```

---

## 🔄 Logic Flow & Concurrency Control
The system implements a locking mechanism to prevent race conditions during high-frequency lead insertions.

### Execution Flowchart
```mermaid
flowchart LR
    Start([Event Trigger]) --> Lock{Try ScriptLock}
    Lock -- Fail --> Exit([Exit - Catch in Fallback])
    Lock -- Success --> Init[Check Sheet Tracking]
    Init --> Scan[Scan for New Rows]
    Scan --> Loop{For Each Row}
    Loop -- Row Found --> Valid{Is Row Empty?}
    Valid -- No --> Exec[Execute LP._execute]
    Exec --> Backoff{"Retry Logic (API, Slack, WA)"}
    Backoff -- Success --> Update[Update Status Cols]
    Backoff -- Max Retries --> DLQ[Push to Dead Letter Queue]
    Update --> Next[Next Row]
    DLQ --> Next
    Next --> Loop
    Loop -- Done --> Pointer[Advance lastRow Property]
    Pointer --> Release[Release Lock]
    Release --> End([End])
```

---

## 🕒 Sequence Diagram: Lead Processing Lifecycle
Detailed method interactions between internal GAS modules and external endpoints.

```mermaid
sequenceDiagram
    participant T as TriggerHandler
    participant P as Processing
    participant LP as LeadProcessor
    participant A as CRM Module
    participant W as WhatsApp Module
    participant S as Slack Module
    participant E as External APIs (Interakt/Slack)

    T->>P: scanSheet(sheet)
    P->>P: Calculate diff (currentLast - prevLast)
    P->>LP: processRow(rowData)
    
    activate LP
    LP->>A: sendLead(payload)
    A->>E: POST /v1/public/track/users/
    E-->>A: 200 OK
    A-->>LP: success
    
    LP->>S: notify(lead)
    S->>E: POST /services/T...
    E-->>S: 200 OK
    S-->>LP: success

    LP->>W: sendWhatsAppMessage(lead)
    W->>E: POST /v1/public/message/
    E-->>W: 200 OK
    W-->>LP: success
    
    LP->>LP: logToSheet(MASTER_LOG)
    deactivate LP
    
    P->>P: setProperty(lastRow, currentLast)
```

---

## 🛠️ Engineering Work Breakdown (WBS)
Granular breakdown of the implementation phases.

```mermaid
gantt
    title Lead Pipeline Development
    dateFormat  YYYY-MM-DD
    axisFormat  %m-%d
    
    section 1. Planning & Design
    Requirements Gathering       :p1, 2026-05-01, 2d
    Architecture Design          :p2, after p1, 2d
    Data Mapping & Schema        :p3, after p2, 1d
    
    section 2. Core Infrastructure
    Config & Secret Management   :i1, 2026-05-06, 1d
    Google Sheets Bootstrapping  :i2, after i1, 1d
    Logger & Audit Trail         :i3, after i2, 1d
    
    section 3. Processing Engine
    Header-aware Row Scanning    :e1, 2026-05-09, 2d
    ScriptLock Concurrency       :e2, after e1, 1d
    Retry/Backoff Pattern        :e3, after e2, 1d
    Payload Formation            :e4, after e3, 1d
    
    section 4. Integrations
    Interakt CRM Configuration   :in1, 2026-05-10, 2d
    WhatsApp Templates Setup     :in2, 2026-05-12, 1d
    WhatsApp API Logic           :in3, after in2, 1d
    Slack Block Kit App Setup    :in4, 2026-05-14, 1d
    Slack Notification Logic     :in5, after in4, 1d
    
    section 5. Reliability & Fallbacks
    Dead Letter Queue (DLQ)      :r1, 2026-05-15, 2d
    Time-based Safety Net Daemon :r2, after r1, 1d
    Alerting on Failures         :r3, after r2, 1d
    
    section 6. Testing & QA
    Unit Testing (GAS)           :t1, 2026-05-18, 2d
    API Load Testing             :t2, 2026-05-19, 2d
    End-to-End System Test       :t3, after t2, 2d
    User Acceptance Testing      :t4, after t3, 2d
    
    section 7. Deployment
    Production Deployment        :d1, 2026-05-25, 1d
    Monitoring Setup             :d2, after d1, 1d
    Documentation Handover       :d3, after d1, 1d
```

---

## 🛡️ Key Technical Features
1.  **Exponential Backoff**: Implementation in `LeadProcessor._execute` ensures transient network failures don't drop leads.
2.  **Atomic Status Updates**: Uses `setValues()` to write CRM, Slack, and WhatsApp statuses in a single IO operation, reducing Sheets API quota usage.
3.  **Smart Pointer Management**: `lastRow` is only advanced after a successful scan, ensuring a crash-proof "checkpoint" system.
4.  **Data Resilience**: The `DeadLetterQueue` (DLQ) persists failed rows in `PropertiesService` for periodic retry by the `handleTimeBased` daemon.
5.  **Extensible Message Templates**: The `13_Message_Template.js` pattern makes it trivial to swap WhatsApp campaigns without touching execution logic.
