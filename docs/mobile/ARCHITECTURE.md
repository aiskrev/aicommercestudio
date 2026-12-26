# Mobile app: architecture

Code: `apps/mobile`. React Native with Expo SDK 58, TypeScript strict, Expo Router. Versions: `ENVIRONMENT.md`.

## Layers

| Folder | Job |
|---|---|
| `app/` | Screens and routes. An unknown route shows `+not-found` |
| `src/ui/` | Colours, type, buttons, fields, charts, sheets, app context |
| `src/features/` | Rules of each module without any screen: brief, ROI, finder, team, solution, quote, export |
| `src/data/` | Encrypted SQLite database, migrations, project store, HTTP client, public configuration |
| `src/core/generated/` | Formulas, rules, texts, icons and public links generated from `apps/web`. Never edited by hand |
| `config/variants.json` | development, preview and production values, and what the owner has confirmed |

## One source for formulas and texts

`apps/mobile/scripts/sync-core.mjs` generates the shared part from `apps/web/src`. `npm run sync:check` fails when the site changes and the app does not (CI).

- **Why not a shared package:** the web image is built with `apps/web` as its only Docker context. A package outside it would break `docker compose build web`.
- **What is excluded:** the script refuses modules that depend on Next, the DOM, session storage or Node.
- **Texts that are true only for a web page** ("kept in this browser") are replaced in `APP_TEXTS`. A new one makes the script fail.
- **Same results:** ROI, readiness, team and solution vectors run in both test suites. `roi.vectors.json` was worked out by a separate program from the documented formulas.

## Data

One SQLite file, encrypted with SQLCipher. The random 256-bit key is in the Android Keystore or iOS Keychain (SecureStore). Android backup is off. Schema changes go through `PRAGMA user_version` migrations; data from a newer app is refused, not damaged. A duplicate project is a full copy, without the state of a sent request.

The project summary (`docs/PROJECT_BRIEF.md`) is one more record of the project, `enquiry`: numbers and keys from the contract, no names and no free text. It stays after a request is sent, unlike on the website, until the user clears it or deletes the project.

If the key or the file cannot be read, the app says so and offers to try again or delete the data. It never deletes by itself.

## Network

| When | Request | Sends |
|---|---|---|
| The user loads online costs | `POST /api/public/team/estimate` | Options from fixed lists |
| The user reaches the last step of a request | `GET /api/public/form-token` | Nothing |
| The user presses "Send request" | `POST /api/public/quote-requests` | Visible text, contacts, options; a random operation key and the project summary, each only when `form-token` names it in `accepts` |

- A POST is never repeated automatically. A lost answer is shown as "we do not know if it was received".
- **Repeating.** The operation key is stored before the POST and kept until a certain answer, also after a restart. A repeat by the user has the same key and the same date in the text, so the server returns the first number. Changed content is refused with 409 and shown as "the studio already has your request". A server that does not name `submission_key` gets no key, and the app warns about a second request as before.
- **Project summary.** It goes only when the user ticks it and sees the lines. When the server does not take it, nothing is sent until the user adds the lines to the text or leaves them out.
- When sending fails or its result is unknown, the app shows the public phone and email. The text can be copied; it is never put in a link.
- Contacts are not stored on the phone. The project keeps only the state, the operation key and the reference number.
- Preview builds do not send requests. They copy the text and open the official form.
- The API marks these requests as `website_contact_form`, like the site's own. A separate mark needs a change in the API (proposal, not made).

## Flag

`projectBrief` in `config/variants.json` shows the project summary: on in development and preview, **off in production**. `check-release.mjs` refuses a production build with it until `ownerConfirmed.projectBrief` is true. Off means no button, no link, no page, no section in the document and nothing sent.

## Decisions

| Decision | Reason |
|---|---|
| No prices in the app | They change on the site; an installed app would show old ones |
| No over-the-air updates | Required for the first release |
| No web view | The tools work natively and offline |
| ROI break-even volume is shown, the comparison of two options inside one calculation is not | The formulas and their vectors are shared and tested; the app already compares two projects |
| Finder gives ROI only the name; Team gives only three costs | The other values are not measured there |
| No analytics or crash SDK | No data leaves without an action of the user |
| `supportsTablet: false` | No checked iPad layout |

What was left out of version 1 and why: `WEB_TO_MOBILE.csv`.

## Release gate

`apps/mobile/scripts/check-release.mjs` refuses a production build with a local or test address, a temporary name or identifier, a debug or mock setting, enabled updates or backup, or a decision the owner has not confirmed. It runs inside `build-android.sh` before every production build. Today it refuses, as it should.
