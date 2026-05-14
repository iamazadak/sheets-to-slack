# Technical Architecture: Meta-to-Interakt Lead Pipeline

This document provides a deep dive into the engineering design, data flow, and error-handling strategies of the Meta Lead Ads integration.

## 🏗️ System Architecture
The system is built as a distributed event-driven pipeline utilizing Google Apps Script (GAS) as an orchestrator and a FastAPI backend as the sink.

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
        API_G[API Wrapper]
        Slack_G[Slack Wrapper]
    end

    subgraph "Service Layer"
        F_API[FastAPI Backend / uvicorn]
        S_API[Slack Webhook API]
    end

    Meta -- "HTTP POST" --> SS
    Triggers -- "Fire Event" --> Proc
    Proc -- "Scan Rows" --> LP
    LP -- "Exponential Backoff" --> API_G
    LP -- "Exponential Backoff" --> Slack_G
    API_G -- "REST POST" --> F_API
    Slack_G -- "Block Kit" --> S_API
    LP -- "Audit Trail" --> Logs
```

---

## 🔄 Logic Flow & Concurrency Control
The system implements a locking mechanism to prevent race conditions during high-frequency lead insertions.

### Execution Flowchart
```mermaid
flowchart TD
    Start([Event Trigger]) --> Lock{Try ScriptLock}
    Lock -- Fail --> Exit([Exit - Catch in Fallback])
    Lock -- Success --> Init[Check Sheet Tracking]
    Init --> Scan[Scan for New Rows]
    Scan --> Loop{For Each Row}
    Loop -- Row Found --> Valid{Is Row Empty?}
    Valid -- No --> Exec[Execute LP._execute]
    Exec --> Backoff{Retry Logic}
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
    participant A as API Module
    participant S as Slack Module
    participant E as External APIs (FastAPI/Slack)

    T->>P: scanSheet(sheet)
    P->>P: Calculate diff (currentLast - prevLast)
    P->>LP: processRow(rowData)
    
    activate LP
    LP->>A: sendLead(payload)
    A->>E: POST /api/leads
    E-->>A: 200 OK
    A-->>LP: success
    
    LP->>S: notify(lead)
    S->>E: POST /services/T...
    E-->>S: 200 OK
    S-->>LP: success
    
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
    section Core Infrastructure
    Config & Bootstrap           :a1, 2026-05-10, 2d
    Logger & Audit Trail         :a2, after a1, 1d
    section Processing Engine
    Row Scanning Logic           :b1, 2026-05-12, 2d
    Concurrency/ScriptLock       :b2, after b1, 1d
    Retry/Backoff Pattern        :b3, after b2, 1d
    section Integration
    FastAPI Lead Sink            :c1, 2026-05-11, 3d
    Slack Block Kit UI           :c2, 2026-05-14, 1d
    section Reliability
    DLQ Implementation           :d1, after b3, 2d
    Time-based Safety Net        :d2, after d1, 1d
```

---

## 🛡️ Key Technical Features
1.  **Exponential Backoff**: Implementation in `LeadProcessor._execute` ensures transient network failures don't drop leads.
2.  **Atomic Status Updates**: Uses `setValues()` to write API and Slack statuses in a single IO operation, reducing Sheets API quota usage.
3.  **Smart Pointer Management**: `lastRow` is only advanced after a successful scan, ensuring a crash-proof "checkpoint" system.
4.  **Data Resilience**: The `DeadLetterQueue` (DLQ) persists failed rows in `PropertiesService` for periodic retry by the `handleTimeBased` daemon.
5.  **Payload Robustness**: The Python API uses Pydantic for validation and includes a `_raw` fallback mapper to handle schema drifts in Meta's webhook payload.
