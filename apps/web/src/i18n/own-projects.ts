import type { Locale } from "@/i18n/config";

/** Labels of the pages with the studio's own projects. The stories are in content/own-projects.ts. */
interface OwnProjectTexts {
  homeLink: string;
  eyebrow: string;
  title: string;
  lead: string;
  metaDescription: string;
  kinds: Record<"own_product" | "technical_demo", string>;
  notClient: string;
  read: string;
  problem: string;
  constraints: string;
  options: string;
  chosen: string;
  built: string;
  check: string;
  why: string;
  figures: string;
  verify: string;
  notShown: string;
  shots: string;
  kind: string;
  service: string;
  shotDate: string;
  contact: string;
  contactLead: string;
}

export const ownProjectTexts: Record<Locale, OwnProjectTexts> = {
  bg: {
    homeLink: "Собствени проекти",
    eyebrow: "Собствени проекти",
    title: "Какво сме направили за себе си",
    lead: "Това са наши проекти, не работа за клиенти. Към всяко твърдение има адрес, на който можете да го проверите.",
    metaDescription: "Собствени проекти на A.I. Commerce Studio: какъв е бил проблемът, какво е изградено, защо така и как да го проверите сами.",
    kinds: { own_product: "Собствен продукт", technical_demo: "Техническа демонстрация" },
    notClient: "Собствен проект на студиото, не клиентска работа.",
    read: "Прочетете историята",
    problem: "Какъв беше проблемът",
    constraints: "Какво трябваше да е изпълнено",
    options: "Какви решения са възможни",
    chosen: "Избраното решение",
    built: "Какво е изградено",
    check: "Проверете",
    why: "Защо така",
    figures: "Числа с дата и източник",
    verify: "Как да проверите сами",
    notShown: "Какво още няма",
    shots: "Как изглежда",
    kind: "Вид",
    service: "Свързана услуга",
    shotDate: "Екранна снимка от",
    contact: "Опишете своя проект",
    contactLead: "Кажете какво искате да постигнете и ще предложим начало.",
  },
  en: {
    homeLink: "Our own projects",
    eyebrow: "Our own projects",
    title: "What we have built for ourselves",
    lead: "These are our projects, not work for clients. Every statement comes with an address where you can check it.",
    metaDescription: "Own projects of A.I. Commerce Studio: what the problem was, what was built, why it was done this way and how to check it yourself.",
    kinds: { own_product: "Our own product", technical_demo: "Technical demonstration" },
    notClient: "The studio's own project, not client work.",
    read: "Read the story",
    problem: "What the problem was",
    constraints: "What had to be met",
    options: "Which solutions are possible",
    chosen: "The chosen solution",
    built: "What was built",
    check: "Check it",
    why: "Why this way",
    figures: "Numbers with a date and a source",
    verify: "How to check it yourself",
    notShown: "What is not there yet",
    shots: "What it looks like",
    kind: "Kind",
    service: "Related service",
    shotDate: "Screenshot from",
    contact: "Describe your project",
    contactLead: "Tell us what you want to achieve and we will suggest where to start.",
  },
};
