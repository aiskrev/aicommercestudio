# Data safety (Play Console), DRAFT for the owner

Basis: `docs/mobile/PRIVACY_MAP.csv`. The account owner confirms the answers in Play Console.

| Question | Proposed answer |
|---|---|
| Does the app collect or share user data? | Yes, if sending requests from the app is approved |
| Encrypted in transit? | Yes (HTTPS; unencrypted traffic is blocked in preview and production) |
| Can users request deletion? | Local projects: in Settings. A sent request: by email to the published contact. The owner confirms the process |
| Personal info: Name, Email address, Phone number | Collected, not shared. Name and email required for a request, phone optional. Purpose: App functionality |
| Personal info: Other info (company, website) | Collected, not shared. Purpose: App functionality |
| Messages / other user-generated content (text of the request) | Collected, not shared. Purpose: App functionality |
| App activity, device IDs, location, crash logs | Not collected |
| Online cost calculation | Sends only options from fixed lists, without identifiers |

The system share sheet hands the file to an app chosen by the user. Google treats a transfer after a specific user action as not "sharing".

If the public version opens the website form instead (`nativeRequests: false`), the app itself collects no personal data.

**Other declarations:** no ads; no government, financial product, health or news app; no account creation, so no account deletion page; target audience 18+ (business tool), proposed; contains no user content visible to others.
