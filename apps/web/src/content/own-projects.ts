import app from "@/assets/projects/studio-app.jpg";
import siteBg from "@/assets/projects/studio-site-bg.jpg";
import siteEn from "@/assets/projects/studio-site-en.jpg";
import type { OwnProject } from "@/lib/own-projects";
import { routes } from "@/lib/routes";

const REPOSITORY = "https://github.com/aiskrev/aicommercestudio";
const COUNTED = "2026-12-25";

/**
 * The studio's own projects (docs/OWN_PROJECTS.md). Only facts that a visitor can check on a public page or in the
 * public repository; every number has a date, a method and a source. A story with something in `missing` stays a draft.
 */
export const OWN_PROJECTS: readonly OwnProject[] = [
  {
    slug: "ai-commerce-studio",
    kind: "own_product",
    status: "published",
    service: "portals_web_apps",
    text: {
      bg: {
        title: "Сайтът и приложението на A.I. Commerce Studio",
        summary: "Собствен проект: двуезичен сайт с безплатни инструменти и демонстрации, и приложение за Android към него.",
        problem:
          "Студиото имаше нужда от място, където човек да разбере услугите, да сметне нещо за своя бизнес и да изпрати запитване, на български или на английски. Обикновен представителен сайт покрива само първото.",
        constraints: [
          "Всяка страница да съществува и на двата езика, със свой адрес.",
          "Инструментите да показват как е сметнат резултатът.",
          "Примерите и симулациите да се различават ясно от работещ продукт.",
          "Сайтът да се ползва от телефон и само с клавиатура.",
        ],
        options: [
          { title: "Платформа за готови сайтове", text: "Бързо начало. Инструментите и работата със запитвания остават за отделна разработка." },
          { title: "Система за управление на съдържание", text: "Удобна, когато много хора променят текстове всеки ден. Добавя още една система за поддръжка." },
          { title: "Собствена уеб система", text: "Страниците, инструментите и запитванията са в един проект и минават през едни и същи проверки.", chosen: true },
        ],
        why: [
          "Текстовете са част от кода, затова всяка промяна в тях минава през същите проверки и остава в историята.",
          "Където е възможно, сметките стават в браузъра и числата на посетителя остават при него.",
          "Приложението се сваля от сайта, а подписаният файл стои в публично хранилище, където може да се сравни.",
        ],
        verify: [
          "Отворете картата на сайта и пребройте адресите за всеки език.",
          "Отворете инструментите и вижте броя над списъка.",
          "Сравнете контролната сума на файла от страницата на приложението с тази в публичното издание.",
          "Разгледайте автоматичните проверки в публичното хранилище с кода.",
        ],
        notShown: [
          "Още няма публикувани клиентски проекти и отзиви.",
          "Няма измерени бизнес резултати, затова не показваме такива.",
          "Приложението не е в Google Play, а за iPhone няма отделно приложение.",
        ],
      },
      en: {
        title: "The A.I. Commerce Studio website and app",
        summary: "Our own project: a website in two languages with free tools and demonstrations, and an Android app that goes with it.",
        problem:
          "The studio needed one place where a person can understand the services, work something out for their own business and send an enquiry, in Bulgarian or in English. An ordinary company website covers only the first part.",
        constraints: [
          "Every page has to exist in both languages, at its own address.",
          "The tools have to show how a result is calculated.",
          "Examples and simulations have to be clearly different from a working product.",
          "The site has to work on a phone and with the keyboard alone.",
        ],
        options: [
          { title: "A website builder", text: "A quick start. The tools and the handling of enquiries still need separate development." },
          { title: "A content management system", text: "Convenient when many people change texts every day. It adds one more system to maintain." },
          { title: "Our own web system", text: "The pages, the tools and the enquiries are one project and go through the same checks.", chosen: true },
        ],
        why: [
          "The texts are part of the code, so every change to them goes through the same checks and stays in the history.",
          "Where possible, the calculations run in the browser and the visitor's numbers stay with them.",
          "The app is downloaded from the site, and the signed file is in a public repository where it can be compared.",
        ],
        verify: [
          "Open the sitemap and count the addresses for each language.",
          "Open the tools and look at the count above the list.",
          "Compare the checksum on the app page with the one in the public release.",
          "Look at the automatic checks in the public code repository.",
        ],
        notShown: [
          "There are no published client projects or reviews yet.",
          "There are no measured business results, so we do not show any.",
          "The app is not in Google Play, and there is no separate iPhone app.",
        ],
      },
    },
    built: [
      { text: { bg: "Страници на български и английски, всяка със свой адрес", en: "Pages in Bulgarian and English, each at its own address" }, proof: { url: "https://ai-commercestudio.com/sitemap.xml" } },
      { text: { bg: "Безплатни инструменти за планиране и сметки", en: "Free tools for planning and calculations" }, proof: { path: routes.tools } },
      { text: { bg: "Демо център, в който всеки пример е обозначен", en: "A demo centre where every example is labelled" }, proof: { path: routes.demoCentre } },
      { text: { bg: "Подписано приложение за Android", en: "A signed Android app" }, proof: { url: `${REPOSITORY}/releases/tag/app-v0.1.1` } },
      { text: { bg: "Автоматични проверки при промяна на кода", en: "Automatic checks when the code changes" }, proof: { url: `${REPOSITORY}/tree/main/.github/workflows` } },
      { text: { bg: "Тестове в браузър, включително за достъпност", en: "Browser tests, accessibility included" }, proof: { url: `${REPOSITORY}/tree/main/apps/web/e2e/tests` } },
    ],
    figures: [
      {
        value: { bg: "266", en: "266" },
        metric: { bg: "публични адреса, по 133 на език", en: "public addresses, 133 per language" },
        method: { bg: "преброени в картата на сайта, преди да добавим тази страница", en: "counted in the sitemap, before this page was added" },
        date: COUNTED,
        source: { url: "https://ai-commercestudio.com/sitemap.xml" },
      },
      {
        value: { bg: "15", en: "15" },
        metric: { bg: "инструмента", en: "tools" },
        method: { bg: "броят над списъка с инструменти", en: "the count above the list of tools" },
        date: COUNTED,
        source: { path: routes.tools },
      },
      {
        value: { bg: "8", en: "8" },
        metric: { bg: "интерактивни симулации", en: "interactive simulations" },
        method: { bg: "преброени в демо центъра", en: "counted in the demo centre" },
        date: COUNTED,
        source: { path: routes.demoCentre },
      },
      {
        value: { bg: "0.1.1", en: "0.1.1" },
        metric: { bg: "версия на приложението за Android", en: "version of the Android app" },
        method: { bg: "от публичното издание", en: "from the public release" },
        date: COUNTED,
        source: { url: `${REPOSITORY}/releases/tag/app-v0.1.1` },
      },
    ],
    shots: [
      {
        image: { bg: siteBg, en: siteEn },
        alt: { bg: "Началната страница на компютър: заглавие вляво и четири плочки с примери вдясно", en: "The homepage on a computer: the headline on the left and four tiles with examples on the right" },
        date: COUNTED,
        device: "desktop",
      },
      {
        image: { bg: app, en: app },
        alt: { bg: "Началният екран на приложението: бутон „Нов проект“ и избор между сайт, онлайн магазин и автоматизация", en: "The home screen of the app, in Bulgarian: a button for a new project and a choice between a website, an online store and automation" },
        date: "2026-12-24",
        device: "mobile",
      },
    ],
    missing: [],
  },
  {
    slug: "moderna-kuhnya",
    kind: "own_product",
    status: "draft",
    service: "store_development",
    text: null,
    built: [],
    figures: [],
    shots: [],
    missing: [
      "public domain of the site, confirmed by the owner",
      "address of a public page for every feature the story names",
      "numbers with date, method and source",
      "public address of the app release",
      "desktop and mobile screenshots that may be published, with descriptions in both languages",
      "approval of the text by the owner",
    ],
  },
];
