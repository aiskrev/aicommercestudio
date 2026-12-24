import type { Locale } from "@/core/content";
import type { ProjectKind } from "@/data/projects";

type L = Record<Locale, string>;
export type SummaryPart = "goals" | "scope" | "dependencies";
export interface Option { key: string; text: L }
export interface Question {
  id: string;
  type: "single" | "multi" | "text";
  label: L;
  hint?: L;
  options?: Option[];
  /** Where the answer goes in the summary. */
  part: SummaryPart;
  /** Hidden unless another answer makes it relevant. */
  showIf?: { id: string; anyOf: string[] };
}
export interface Step { id: string; title: L; questions: Question[] }

export const UNKNOWN = "unknown";
export const TEXT_MAX = 600;

const l = (bg: string, en: string): L => ({ bg, en });
const o = (key: string, bg: string, en: string): Option => ({ key, text: { bg, en } });

export const BRIEF_STEPS: Record<ProjectKind, Step[]> = {
  website: [
    { id: "goal", title: l("Цел и аудитория", "Goal and audience"), questions: [
      { id: "goal", type: "multi", part: "goals", label: l("Какво трябва да постигне сайтът?", "What should the site achieve?"), options: [o("enquiries", "Повече запитвания", "More enquiries"), o("present", "Ясно представяне на услугите", "A clear presentation of services"), o("trust", "Доверие при нови клиенти", "Trust with new customers"), o("campaign", "Страница за кампания", "A campaign page"), o("replace", "Замяна на стар сайт", "Replacing an old site")] },
      { id: "audience", type: "text", part: "goals", label: l("За кого е сайтът?", "Who is the site for?"), hint: l("Например фирми в строителството, родители, туристи.", "For example construction companies, parents, tourists.") },
    ] },
    { id: "content", title: l("Езици и съдържание", "Languages and content"), questions: [
      { id: "languages", type: "multi", part: "scope", label: l("На какви езици?", "In which languages?"), options: [o("bg", "Български", "Bulgarian"), o("en", "Английски", "English"), o("other", "Други езици", "Other languages")] },
      { id: "content_ready", type: "single", part: "dependencies", label: l("Имате ли текстове и снимки?", "Do you have texts and photos?"), options: [o("ready", "Да, готови са", "Yes, they are ready"), o("partly", "Отчасти", "Partly"), o("none", "Не, трябва да се създадат", "No, they have to be created")] },
      { id: "pages", type: "multi", part: "scope", label: l("Кои са ключовите страници?", "Which are the key pages?"), options: [o("services", "Услуги", "Services"), o("about", "За нас", "About"), o("portfolio", "Проекти", "Projects"), o("blog", "Блог или новини", "Blog or news"), o("contact", "Контакти", "Contact"), o("booking", "Резервации", "Booking")] },
    ] },
    { id: "requests", title: l("Запитвания и системи", "Requests and systems"), questions: [
      { id: "leads", type: "single", part: "scope", label: l("Как да идват запитванията?", "How should requests come in?"), options: [o("form", "Форма и имейл", "Form and email"), o("phone", "Предимно по телефон", "Mostly by phone"), o("crm", "Направо в CRM", "Straight into a CRM")] },
      { id: "integrations", type: "multi", part: "dependencies", label: l("С какво трябва да се свърже?", "What should it connect to?"), options: [o("crm", "CRM", "CRM"), o("calendar", "Календар", "Calendar"), o("newsletter", "Имейл бюлетин", "Email newsletter"), o("analytics", "Анализ на посещенията", "Visit analytics"), o("none", "Нищо засега", "Nothing for now")] },
      { id: "current_site", type: "text", part: "dependencies", label: l("Какво да се запази от сегашния сайт?", "What should be kept from the current site?"), hint: l("Адреси, текстове, домейн. Без пароли.", "Addresses, texts, domain. No passwords."), showIf: { id: "goal", anyOf: ["replace"] } },
    ] },
  ],
  store: [
    { id: "catalogue", title: l("Каталог", "Catalogue"), questions: [
      { id: "goal", type: "multi", part: "goals", label: l("Какво искате да постигнете?", "What do you want to achieve?"), options: [o("start", "Старт на онлайн продажби", "Start selling online"), o("move", "Преместване от друга платформа", "Move from another platform"), o("orders", "По-малко ръчна работа по поръчките", "Less manual work on orders"), o("markets", "Нови пазари", "New markets")] },
      { id: "products", type: "single", part: "scope", label: l("Колко продукта имате?", "How many products do you have?"), options: [o("lt100", "До 100", "Up to 100"), o("lt1000", "100–1 000", "100–1,000"), o("lt10000", "1 000–10 000", "1,000–10,000"), o("more", "Над 10 000", "Over 10,000")] },
      { id: "variants", type: "single", part: "scope", label: l("Имат ли варианти, например размер и цвят?", "Do they have variants such as size and colour?"), options: [o("no", "Не", "No"), o("simple", "Да, един или два признака", "Yes, one or two attributes"), o("complex", "Да, много признаци или конфигуриране", "Yes, many attributes or configuration")] },
    ] },
    { id: "checkout", title: l("Плащане и доставка", "Payment and delivery"), questions: [
      { id: "payments", type: "multi", part: "scope", label: l("Как плащат клиентите?", "How do customers pay?"), options: [o("card", "Карта", "Card"), o("cod", "Наложен платеж", "Cash on delivery"), o("bank", "Банков превод", "Bank transfer"), o("invoice", "Отложено плащане за фирми", "Deferred payment for companies"), o("subscription", "Абонамент", "Subscription")] },
      { id: "delivery", type: "multi", part: "dependencies", label: l("Как доставяте?", "How do you deliver?"), options: [o("courier", "Куриер до адрес", "Courier to an address"), o("office", "Офис или автомат", "Office or locker"), o("own", "Собствен транспорт", "Own transport"), o("pickup", "Вземане от място", "Store pickup")] },
      { id: "markets", type: "multi", part: "scope", label: l("Към кои пазари продавате?", "Which markets do you sell to?"), options: [o("bg", "България", "Bulgaria"), o("eu", "Държави от ЕС", "EU countries"), o("other", "Извън ЕС", "Outside the EU")] },
    ] },
    { id: "systems", title: l("Системи и прехвърляне", "Systems and migration"), questions: [
      { id: "erp", type: "single", part: "dependencies", label: l("Има ли ERP или складова система?", "Is there an ERP or warehouse system?"), options: [o("api", "Да, с API", "Yes, with an API"), o("files", "Да, обмен с файлове", "Yes, file exchange"), o("no", "Не", "No")] },
      { id: "migration", type: "multi", part: "dependencies", label: l("Какво трябва да се прехвърли?", "What has to be moved?"), options: [o("products", "Продукти", "Products"), o("customers", "Клиенти", "Customers"), o("orders", "История на поръчките", "Order history"), o("urls", "Адреси на страници за SEO", "Page addresses for SEO")], showIf: { id: "goal", anyOf: ["move"] } },
    ] },
  ],
  automation: [
    { id: "process", title: l("Процес", "Process"), questions: [
      { id: "process", type: "text", part: "goals", label: l("Кой процес се повтаря?", "Which process repeats?"), hint: l("Опишете стъпките накратко, без лични данни на клиенти.", "Describe the steps briefly, without customers' personal data.") },
      { id: "goal", type: "multi", part: "goals", label: l("Какво искате да се подобри?", "What should improve?"), options: [o("time", "По-малко ръчна работа", "Less manual work"), o("errors", "По-малко грешки", "Fewer errors"), o("speed", "По-бърз отговор", "Faster response"), o("scale", "Повече обем със същия екип", "More volume with the same team")] },
    ] },
    { id: "volume", title: l("Честота и време", "Frequency and time"), questions: [
      { id: "frequency", type: "single", part: "scope", label: l("Колко често се случва?", "How often does it happen?"), options: [o("many_daily", "Много пъти на ден", "Many times a day"), o("daily", "Всеки ден", "Every day"), o("weekly", "Всяка седмица", "Every week"), o("monthly", "Всеки месец или по-рядко", "Monthly or less")] },
      { id: "duration", type: "single", part: "scope", label: l("Колко време отнема един случай?", "How long does one case take?"), options: [o("lt5", "До 5 минути", "Up to 5 minutes"), o("lt15", "5–15 минути", "5–15 minutes"), o("lt60", "15–60 минути", "15–60 minutes"), o("more", "Над час", "Over an hour")] },
    ] },
    { id: "control", title: l("Данни, проверки и изключения", "Data, checks and exceptions"), questions: [
      { id: "sources", type: "multi", part: "dependencies", label: l("Откъде идват данните?", "Where does the data come from?"), options: [o("email", "Имейли", "Emails"), o("documents", "PDF и документи", "PDFs and documents"), o("sheets", "Таблици", "Spreadsheets"), o("store", "Онлайн магазин", "Online store"), o("erp", "ERP или CRM", "ERP or CRM"), o("paper", "Хартия", "Paper")] },
      { id: "checks", type: "single", part: "scope", label: l("Кой проверява резултата?", "Who checks the result?"), options: [o("always", "Човек проверява всичко", "A person checks everything"), o("sample", "Проверява се част от случаите", "A sample is checked"), o("none", "Никой в момента", "Nobody at the moment")] },
      { id: "exceptions", type: "text", part: "dependencies", label: l("Какви изключения има?", "What exceptions are there?"), hint: l("Например липсваща наличност или непълен адрес.", "For example missing stock or an incomplete address.") },
    ] },
  ],
  support: [
    { id: "stack", title: l("Какво поддържаме", "What needs support"), questions: [
      { id: "stack", type: "single", part: "dependencies", label: l("На какво работи системата?", "What does the system run on?"), options: [o("shopify", "Shopify", "Shopify"), o("woocommerce", "WordPress / WooCommerce", "WordPress / WooCommerce"), o("custom", "Собствена разработка", "Custom development"), o("other", "Друга платформа", "Another platform")] },
      { id: "goal", type: "multi", part: "goals", label: l("Какво искате?", "What do you want?"), options: [o("fix", "Да се отстрани проблем", "Fix a problem"), o("care", "Редовна грижа", "Regular care"), o("speed", "По-бърз сайт", "A faster site"), o("security", "По-добра защита", "Better protection")] },
    ] },
    { id: "symptoms", title: l("Симптоми и критичност", "Symptoms and urgency"), questions: [
      { id: "symptoms", type: "text", part: "goals", label: l("Какво не работи добре?", "What is not working well?"), hint: l("Кога се случва и какво вижда клиентът. Без пароли.", "When it happens and what the customer sees. No passwords."), showIf: { id: "goal", anyOf: ["fix", "speed"] } },
      { id: "impact", type: "single", part: "scope", label: l("Колко пречи на работата?", "How much does it disrupt work?"), options: [o("blocked", "Продажбите или работата са спрени", "Sales or work have stopped"), o("degraded", "Работи, но с проблеми", "It works, but with problems"), o("minor", "Дребно неудобство", "A minor inconvenience"), o("planned", "Няма проблем, планираме напред", "No problem, planning ahead")] },
    ] },
    { id: "scope", title: l("Желан обхват", "Desired scope"), questions: [
      { id: "coverage", type: "multi", part: "scope", label: l("Какво да включва поддръжката?", "What should support include?"), options: [o("updates", "Обновявания", "Updates"), o("backups", "Архиви и проверка на възстановяване", "Backups and restore checks"), o("monitoring", "Наблюдение", "Monitoring"), o("changes", "Малки промени", "Small changes"), o("integrations", "Грижа за интеграции", "Care for integrations")] },
      { id: "owner", type: "single", part: "dependencies", label: l("Кой има достъп до хостинга и кода?", "Who has access to hosting and code?"), options: [o("us", "Нашият екип", "Our team"), o("vendor", "Външен изпълнител", "An external vendor"), o("mixed", "Разпределен е", "It is shared")] },
    ] },
  ],
};
