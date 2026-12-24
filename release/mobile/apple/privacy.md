# App Privacy (App Store Connect), DRAFT for the owner

Basis: `docs/mobile/PRIVACY_MAP.csv`. The answers are a proposal. The account owner confirms them in App Store Connect.

| Question | Proposed answer | Reason |
|---|---|---|
| Does the app collect data? | Yes, if sending requests from the app is approved | A request sends name, company, email and text |
| Contact Info: Name, Email Address, Phone Number (optional) | Collected, linked to the user, purpose App Functionality | Only when the user presses "Send request" |
| User Content: Other User Content | Collected, linked to the user, purpose App Functionality | The text of the request |
| Other Data: company name, website, budget, timeline | Collected, linked to the user, purpose App Functionality | Same request |
| Tracking | No | No advertising or analytics SDK |
| Diagnostics, Usage Data, Identifiers, Location | Not collected by the app | No such SDK. The server keeps a hashed IP address to limit abuse: the owner checks how to declare it |

If the public version opens the website form instead (`nativeRequests: false`), the app itself collects nothing except the optional anonymous cost calculation.

**Privacy manifests.** React Native and the Expo packages bring their own `PrivacyInfo.xcprivacy`. Required reason APIs declared there: UserDefaults, file timestamp, system boot time, disk space. Tracking is `false`. The final report must be generated in Xcode from the archive (Product > Archive > Generate Privacy Report): NOT RUN, no Mac.

**Encryption.** The app uses HTTPS from the system and SQLCipher (AES-256) for the local file. SQLCipher is a standard algorithm that is not part of Apple's operating system, so "No encryption" is not a correct answer. The owner answers the export compliance questions in App Store Connect. Apple also lists separate French rules for apps with secure storage. `ITSAppUsesNonExemptEncryption` is deliberately not set in the configuration.
