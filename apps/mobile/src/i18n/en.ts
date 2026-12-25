import type { UiText } from "@/i18n/bg";

export const en: UiText = {
  tabs: { home: "Home", tools: "Tools", projects: "Projects", studio: "Studio" },
  common: {
    values: "Values", result: "Result", seeResult: "See the result", saveResult: "Save the result", notSaved: "This result is not saved yet.", missing: "An answer is missing", table: "Chart values", choose: "Choose", change: "Change", none: "None", of: "{n} of {total}", actions: "Actions", remove: "Remove", chosenKeys: "Selected: {n}",
    save: "Save", saved: "Saved", cancel: "Cancel", close: "Close", back: "Back", next: "Next", skip: "Skip",
    done: "Done", edit: "Edit", delete: "Delete", open: "Open", all: "All", yes: "Yes", no: "No", optional: "optional",
    step: "Step {n} of {total}", selected: "selected", showMore: "Show details", showLess: "Hide details", settings: "Settings",
    draftSaved: "Your draft is kept on this device.", stale: "Some changes are not in the saved result.", undo: "Undo",
    secret: "This looks like a password, key or token. Remove it.", notFoundTitle: "Screen not found", notFoundText: "The link does not lead to an existing project or section.", toHome: "Go to Home", linkCopied: "No app can open this link. Copied: {value}",
  },
  kinds: {
    website: { title: "Website", text: "A new site or an update of an existing one" },
    store: { title: "Online store", text: "Catalogue, payments, delivery and ERP" },
    automation: { title: "Automation", text: "A repeated process that takes time" },
    support: { title: "Support", text: "Problems and care for a live site or store" },
  },
  home: {
    title: "Describe your project before you pay for it",
    lead: "A brief, scenarios and a comparison on your phone. No sign-up, no internet.",
    newProject: "New project", continue: "Continue", continueText: "Last changed: {date}", start: "Where do we start?", recent: "Recent projects", seeAll: "All projects",
    privacy: "Your data stays on this device until you share it yourself.",
  },
  newProject: {
    title: "New project", kind: "What kind of project is it?", name: "Project name", nameHint: "For example “Order processing”.", namePlaceholder: "Order processing",
    nameError: "Enter a name of at least 2 characters.", kindError: "Choose a project type.", create: "Create project",
  },
  projects: {
    title: "Projects", search: "Search by name", active: "Active", archived: "Archive", empty: "No projects yet", emptyText: "Create your first one. It stays on this device.",
    noMatch: "No projects match this filter", noMatchText: "Change the search or the type.", emptyArchive: "The archive is empty", compare: "Compare projects",
    updated: "Changed: {date}", actions: "Actions", rename: "Rename", renameTitle: "New name", duplicate: "Duplicate", archive: "Archive", restore: "Restore from archive",
    deleteTitle: "Delete “{name}”?", deleteText: "The brief, results and notes are deleted from this device. This cannot be undone. A request you already sent is not deleted.",
    copyName: "{name} (copy)", duplicated: "The copy is ready. The original has not changed.", archivedDone: "The project is in the archive.", restoredDone: "The project is restored.", deletedDone: "The project is deleted.",
  },
  project: {
    brief: "Brief", briefText: "Short questions and a summary you can edit", briefDone: "Questions answered: {n} of {total}",
    results: "Calculations and analyses", notStarted: "Not started", draft: "Draft", savedAt: "Result saved on {date}", more: "More tools",
    services: "Added services", addService: "Add a service", removeService: "Remove {name}", notes: "Internal notes", notesHint: "Only you see them. They stay out of the document and the request unless you add them.",
    share: "Share the brief", quote: "Prepare a request", compareOriginal: "Compare with the original", compare: "Compare with another project", sent: "Request sent: {ref}", sentUnknown: "Request with unknown status",
  },
  brief: {
    title: "Brief", unknown: "I don't know", intro: "No question is required. Do not enter passwords, customer lists or card numbers.", toSummary: "Go to the summary",
    summary: "Summary", summaryText: "Built from your answers. You can change every part.", goals: "Goals", scope: "Chosen scope", dependencies: "Dependencies", open: "Open questions", next: "Next steps",
    noGoals: "The goal is not described yet.", noScope: "The scope is not chosen yet.", noDependencies: "No dependencies stated.", noOpen: "No open questions.", edited: "Edited by you", regenerate: "Restore the text from the answers",
    editAnswers: "Back to the questions", note: "The summary is not a quote and promises no price, date or effect.", unanswered: "To clarify: {q}", serviceItem: "Service: {name}",
  },
  roi: {
    save: "Save the result", fixFields: "Complete the marked fields to see the result.", savedTitle: "Last saved result", showSaved: "Show the saved result", outdated: "The values have changed. The saved result is for the previous ones.",
    original: "Your values", loss: "loss", gain: "benefit", how: "How it is calculated", fromTeam: "from AI team", fromFinder: "from the process analysis", scenarioNote: "The base scenario uses your values without adjustments.",
    negative: "A negative number means the solution costs more than it saves.", oldModel: "This result was calculated with model {old}. The current one is {current}. The old result stays unchanged.", recalcCopy: "Recalculate in a copy",
    chartCost: "Monthly cost: {now} now, {after} after automation.", chartCumulative: "Cumulative effect: start {start}, end of month {n}: {end}.", copyName: "{name} (new model)",
  },
  finder: { addProcess: "Add a process", toResult: "See the result", toRoi: "Calculate the effect of this process", roiTitle: "Where should we calculate it?", roiHere: "In this project", roiNew: "In a new project", roiHereText: "Only the process name is carried over. Numbers already in the calculator stay.", editRatings: "Change the ratings" },
  team: {
    toRoi: "Carry the costs over to ROI", costs: "Indicative costs", costsText: "Costs are calculated on the studio's server. Only the options you chose from lists are sent: industry, size, departments, roles, systems and approval level. No names, text or contacts are sent.",
    calculate: "Calculate costs online", calculating: "Calculating…", oneTime: "One-time build", monthlyRun: "Infrastructure and model per month", monthlyMaintenance: "Monitoring and maintenance per month", expected: "Expected scenario. Indicative, not a quote.",
    toRoiText: "Only the three costs are carried over. You enter the savings.", costOffline: "No connection. The rest of the plan works offline.", costStale: "The server uses a newer model. Update the app to calculate costs.", costError: "Costs cannot be calculated right now. Try again later.", costOff: "This version does not connect to the server. Enter the costs directly in the calculator.", seeResult: "See the plan",
  },
  compare: {
    title: "Comparison", pick: "Choose two projects with a saved ROI result.", first: "First project", second: "Second project", none: "You need at least two projects with a saved ROI result.", metric: "Metric", difference: "Difference", scenario: "Scenario",
    periods: "The periods differ: {a} and {b} months. Whole-period metrics are not comparable.", align: "Compare both over {n} months", aligned: "Both projects are recalculated over {n} months for this comparison only. The saved results have not changed.", ownPeriods: "Use their own periods",
    models: "The results come from different model versions ({a} and {b}) and are not comparable. Recalculate the older one in a copy.", notComparable: "not comparable", inputs: "Different input values", sameInputs: "The input values are the same.", swap: "Swap", same: "Choose two different projects.",
  },
  tools: {
    title: "Tools", lead: "They all work on your phone without sign-up. The result is kept in a project.", needs: "What you need", gives: "What you get", start: "Start", pickProject: "In which project?", newForTool: "New project", minutes: "about {n} min",
    items: {
      brief: { title: "Brief assistant", solves: "Turns your idea into a clear brief.", needs: "Answers to short questions. “I don't know” is an answer too.", gives: "Goals, scope, dependencies and open questions." },
      roi: { title: "ROI calculator", solves: "Shows whether an automation is worth it.", needs: "Volume, time and costs of one process.", gives: "Three scenarios, payback and the formulas." },
      finder: { title: "Automation finder", solves: "Ranks your processes by suitability.", needs: "Up to 5 processes rated on 10 criteria.", gives: "A ranking, risk, blockers and a first step." },
      team: { title: "AI team", solves: "Suggests roles and where a person approves.", needs: "Departments, main problem and environment.", gives: "Roles, workflows, risks and phases." },
      readiness: { title: "AI readiness", solves: "Shows what is missing before you start.", needs: "12 answers about your company.", gives: "A score, blockers and a 90-day plan." },
      solution: { title: "Solution builder", solves: "Combines compatible components.", needs: "Goal, workflow, data and approval level.", gives: "A reference architecture and roles." },
      library: { title: "AI agent library", solves: "Describes 12 typical roles.", needs: "Nothing. Browse and filter.", gives: "Data, risks and prerequisites of each role." },
    },
    rules: "Results are calculated by fixed rules. No AI model writes them.",
  },
  studio: {
    title: "Studio", services: "Services", packages: "Project packages", process: "How we work", about: "About the studio", contact: "Contact", app: "The app", privacy: "Privacy in the app", website: "Open the website", update: "Check for a new version", version: "Version {version} ({build})",
    catalogue: "The catalogue is part of the app, version {version}. Prices are given in a written quote.", addToProject: "Add to a project", prepareQuote: "Prepare a request", added: "The service is added.", includes: "What it includes", signals: "When it fits", deliverables: "What you get", inputs: "What we need from you", limits: "What it does not include", faq: "Questions", call: "Call us", email: "Write to us", form: "Official form on the website", testBuild: "Test version",
  },
  export: {
    title: "Share", sections: "What to include", preview: "Preview", sharePdf: "Share PDF", shareText: "Share as text", copy: "Copy the text", copied: "The text is copied.", creating: "Creating the PDF…", failed: "The PDF was not created. Try again or share the text.", unavailable: "Sharing is not available on this device.",
    note: "Nothing is sent automatically. You choose the app and the recipient.", nothing: "Choose at least one section.", nothingYet: "This project has nothing to share yet. Complete the brief or make a calculation.",
    s: { brief: "Brief", roi: "ROI and scenarios", assumptions: "Input values and assumptions", finder: "Process analysis", team: "AI team", readiness: "AI readiness", solution: "AI solution", services: "Services", notes: "Internal notes" },
    generated: "Created on {date} with A.I. Commerce Studio {version}.", disclaimer: "This document is built from the data you entered. It is not a quote and guarantees no result.", model: "Model {version}, calculated on {date}", page: "Project", notesWarning: "Notes are internal. Include them only if the recipient should see them.",
  },
  quote: {
    title: "Request", steps: { review: "Review", choose: "Data", contact: "Contact", send: "Send" }, recipient: "Recipient", purpose: "Purpose", purposeText: "Answering your request and preparing a written quote.", chooseText: "Only what you choose is sent. No PDF, notes or other projects are attached.",
    message: "Text of the request", messageHint: "You can change it. Exactly this text is sent.", counter: "{n} / {max} characters", tooLong: "The text is {n} characters over the limit. Shorten it or remove a section: nothing is cut automatically.", tooShort: "At least {n} characters are needed.", links: "At most 3 links in the text.", editedNote: "You changed the text. Choosing sections again rebuilds it.", rebuild: "Rebuild the text", rebuildConfirm: "Your changes to the text will be lost.",
    contactNote: "Your contact details are not kept on the device.", privacyRead: "Read the policy", finalCheck: "Check before sending", send: "Send the request", sending: "Sending…", waiting: "Preparing…", createsRecord: "Sending creates a real request to the studio.",
    ok: "The request is received", reference: "Reference number", okText: "We kept the number in the project. Your contact details are not kept on the device.",
    unknown: "We don't know if the request was received", unknownText: "The connection dropped after sending started. We don't repeat it automatically, to avoid two requests. Check with the studio by phone or email.", sendAgain: "Send again", sendAgainText: "The studio may receive a second request. Send again?",
    offline: "No connection. Nothing was sent. The text is kept as a draft.", token: "The form expired or was sent too quickly. Nothing was recorded. Try again.", rate: "Too many attempts. Nothing was recorded. Try again in {n} min.", invalid: "The server did not accept some fields. Nothing was recorded.", spam: "The text has too many links. Nothing was recorded.", rejected: "The server refused the request. Nothing was recorded.",
    browserTitle: "Send through the website", browserText: "This test version does not send requests. Copy the text and paste it into the official form, which opens in your browser.", copyAndOpen: "Copy and open the form", openForm: "Open the official form", alreadySent: "This project already has a sent request with number {ref}.", newRequest: "Prepare a new request", service: "Service", server: "Server",
  },
  settings: {
    title: "Settings", language: "Language", theme: "Theme", themes: { system: "Same as system", light: "Light", dark: "Dark" }, data: "Data on this device", dataText: "Projects are kept in an encrypted file on this device. We have no copy and they are left out of cloud backup. Removing the app deletes them.",
    clear: "Delete all projects", clearTitle: "Delete everything?", clearText: "All projects, results, notes and temporary files are deleted from this device. This cannot be undone. Requests you already sent are not deleted.", cleared: "Local data is deleted.", count: "Projects on this device: {n}",
  },
  privacy: {
    title: "Privacy in the app",
    sections: [
      { h: "What stays on the phone", p: "Projects, answers, calculations, notes, language and theme. The file is encrypted and its key is in the system's secure storage. The app has no ads, behaviour tracking or account." },
      { h: "What leaves the phone", p: "Nothing until you ask. “Share” hands the chosen document to the app you pick. “Calculate costs online” sends only options chosen from lists. “Send the request” sends the text you see and the contact details you enter." },
      { h: "Who receives a request", p: "Iskrev Consulting Ltd, which runs A.I. Commerce Studio. The data is used to answer your request. How long it is kept and your rights are described in the website policy." },
      { h: "How to delete data", p: "Delete local projects in “Settings”. This does not delete a request you already sent. For that, write to the address in “Contact” and give the reference number." },
    ],
    policy: "Privacy policy on the website", offlineCopy: "Copy of the policy in the app",
  },
  startup: { title: "Local data cannot be opened", text: "The project file cannot be read. Close the app and try again. If that does not help, you can delete the data and start over.", newer: "The data comes from a newer version of the app. Update the app to open it.", noKey: "The project file is here, but its key is missing on this device. This happens, for example, after moving to a new phone. Without the key the projects cannot be read. If you still have the old phone, they are still on it.", code: "Error code: {code}", retry: "Try again", reset: "Delete the data" },
};
