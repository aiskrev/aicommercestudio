import type { appPage as bgAppPage } from "@/content/bg/app-page";

/** Mobile application page (shown only while a file is published, lib/mobile-release.ts). */
export const appPage: typeof bgAppPage = {
  metaTitle: "Android app and iPhone home screen icon",
  metaDescription:
    "The free A.I. Commerce Studio app for Android: project briefs, ROI scenarios and comparison, with no account and no internet connection. How to add the site to an iPhone.",
  navLabel: "Mobile app",
  band: {
    title: "The studio on your phone",
    lead: "Point your phone’s camera at the code or use the button.",
    android: {
      title: "For Android",
      text: "A free app. The main tools also work offline. You download it from this site, not from Google Play.",
      button: "Download for Android",
      qr: "QR code to the download page of the Android app",
    },
    iphone: {
      title: "For iPhone",
      text: "Add the site as an icon on your home screen. There is nothing to download and no App Store needed.",
      button: "Add to iPhone",
      qr: "QR code to the instructions for iPhone",
    },
  },
  eyebrow: "Mobile app",
  title: "Plan your project from your phone",
  lead: "Describe a project, calculate its return in three scenarios and share the result as a PDF. Free, with no account and no advertising.",
  android: {
    title: "For Android",
    lead: "The app is downloaded directly from here, not from Google Play. The main tools also work offline, and projects are kept encrypted on the phone.",
    download: "Download for Android",
    facts: { version: "Version", size: "Size", needs: "Requires", needsValue: "Phone or tablet with Android 7.0 or later", date: "Published" },
    stepsTitle: "How to install it",
    steps: [
      "Tap the download button on your phone and open the downloaded file.",
      "The phone will warn you that the file does not come from Google Play and may ask for a permission for the browser. Allow it only for this installation.",
      "Confirm the installation. You can then switch the permission off again in the phone settings.",
    ],
    notesTitle: "Good to know",
    notes: [
      "New versions are not installed automatically. Download them here and install them over the old one; your projects stay.",
      "If you remove the app, the projects saved in it are deleted.",
      "A request is sent to us only after you have read the text and confirmed.",
      "The file is hosted on GitHub, so your phone connects to that service when you download it.",
    ],
    verifyTitle: "Check the file",
    verifyText: "For people who want to make sure the file is ours:",
    fileSha: "SHA-256 of the file",
    certSha: "SHA-256 of the certificate",
  },
  iphone: {
    title: "For iPhone",
    lead: "There is no separate app to download for iPhone. You can add the site as an icon on the home screen. It opens full screen and needs an internet connection.",
    stepsTitle: "How to add it",
    steps: ["Open this site in Safari.", "Tap the share button and choose “Add to Home Screen”.", "Confirm with “Add”."],
    tools: "Open the online tools",
  },
  privacy: "How we process data in the app",
};
