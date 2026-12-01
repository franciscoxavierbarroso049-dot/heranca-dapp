# Whitepaper — Decentralized Digital Custody and Continuity

## 1. Executive Summary
This project presents a decentralized approach to digital custody, long-term preservation, and continuity of critical information and digital assets, built to operate without centralized gatekeepers and with open-source code that anyone can inspect, test, and audit.

The architecture combines permanent storage on **Arweave** (via the **Irys SDK**), local client-side encryption in the user's browser (**PBKDF2** and **AES**), encrypted recovery support via Google Drive strictly for forgotten-password recovery, and an open operational model where the community can audit the codebase and participate actively — including through **alert bots** and distributed monitoring.

## 2. Problem and Motivation
Traditional digital custody and inheritance models concentrate trust in closed entities, private servers, or slow, opaque processes. Key challenges include:
- **Third-party dependence and censorship risk:** unilateral rule changes, account restrictions, or shutdowns of centralized services.
- **Data fragility:** risk of losing important records when storage relies on conventional servers or temporary retention.
- **Recovery friction:** permanent loss of access when users forget credentials without a user-controlled encrypted recovery mechanism.
- **Phishing exposure:** notification messages containing external links can be exploited by attackers to mislead recipients.

## 3. Design Principles and Open Auditability
- **Community auditability and open source:** trust should not depend on blind faith in a single entity or creator; open-source code enables anyone to read, verify, challenge, and audit the software independently.
- **Autonomy and continuity:** designed to remain resilient and operable over time without relying on ongoing intervention from the project's initiator.
- **Inclusive community participation:** open pathways for community members to contribute, validate behavior, and operate **alert bots** and helpful monitoring tools.
- **Client-side encryption (zero-trust):** sensitive authentication secrets (such as 2FA/TOTP) are encrypted locally in the browser before any export or external storage.
- **Data permanence:** records and materials intended for long-term preservation are routed through **Irys / Arweave**.
- **Anti-phishing notifications:** alerts sent to beneficiaries/heirs are written in **English** and **contain no links (URLs)** to reduce the risk of malicious link redirection.
- **Accessibility across 12 languages:** interface support in **12 languages** to broaden usability across regions and devices.

## 4. System Architecture and Components

### 4.1 Web Application and Network Layer
- Built with React, TypeScript, and Vite, using **Wagmi**, **RainbowKit**, and **Viem** on **Base (`chainId: 8453`)**.
- Public source code allows users and independent reviewers to inspect application logic, verify browser behavior, and follow project updates transparently.

### 4.2 Permanent Storage (Irys / Arweave)
- Files and references requiring durable preservation are uploaded through the **Irys SDK** to **Arweave**, prioritizing long-term availability and immutability over centralized hosting.

### 4.3 Local Security and Google Drive Recovery
- **Client-side encryption:** authentication secrets are encrypted locally in the browser using **PBKDF2** and **AES**, with a random salt
-