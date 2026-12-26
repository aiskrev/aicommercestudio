import type { Locale } from "@/i18n/config";
import type { GoalKey, GoalTarget } from "@/lib/goals";

/** Texts of the quick choice on the homepage. Titles of services and tools come from the content (lib/goal-links.ts). */
export interface GoalTexts {
  question: string;
  hint: string;
  best: string;
  alternative: string;
  minutes: string;
  unsure: string;
  goals: Record<GoalKey, string>;
  /** Why this page helps with the goal. No promise of a result. */
  reasons: Record<GoalTarget, string>;
}

const bg: GoalTexts = {
  question: "Какво искате да постигнете?",
  hint: "Изберете цел и ще видите откъде да започнете и каква е другата възможност.",
  best: "Най-подходящо начало",
  alternative: "Друга възможност",
  minutes: "около {n} мин",
  unsure: "Не знам откъде да започна. Помогнете ми да избера инструмент",
  goals: {
    new_site: "Нов сайт или магазин",
    more_orders: "Повече поръчки в магазина",
    stop_manual_transfer: "Край на ръчното прехвърляне на данни",
    connect_systems: "Свързване на системи",
    reliability: "По-надежден и бърз сайт",
    support: "Поддръжка",
  },
  reasons: {
    websites: "Видовете сайтове, какво включва всеки и ориентировъчните цени.",
    configurator: "Отбележете какво ви трябва и вижте кой пакет отговаря.",
    packages: "Готови обхвати за сайт и магазин, с ориентировъчни цени.",
    analytics: "Първо се вижда къде посетителите се отказват, после какво да се промени.",
    seo: "Когато магазинът се намира трудно в търсачките.",
    roi: "Сметнете с ваши числа колко време отнема ръчната работа и дали промяната си струва.",
    finder: "Сравнете процесите си и вижте кой да автоматизирате първо.",
    automation: "Какво включва автоматизацията и къде решава човек.",
    integrations: "Връзка между магазин, склад, счетоводство и CRM.",
    data_integration: "Въпроси, които показват дали данните и системите ви са готови за свързване.",
    patterns: "Начините за свързване на системи и кога кой е подходящ.",
    security: "Преглед и подобрения на скоростта и сигурността на работещ сайт.",
    observability: "Кратка самооценка: ще разберете ли навреме, когато нещо спре.",
    care_plans: "Какво влиза в месечната поддръжка и какво не.",
    maintenance: "За работещ магазин на Shopify или WooCommerce.",
  },
};

const en: GoalTexts = {
  question: "What do you want to achieve?",
  hint: "Choose a goal to see where to start and what the other option is.",
  best: "Best place to start",
  alternative: "Another option",
  minutes: "about {n} min",
  unsure: "I don't know where to start. Help me choose a tool",
  goals: {
    new_site: "A new website or store",
    more_orders: "More orders in my store",
    stop_manual_transfer: "No more copying data by hand",
    connect_systems: "Connecting systems",
    reliability: "A more reliable, faster site",
    support: "Ongoing support",
  },
  reasons: {
    websites: "The kinds of website, what each includes and the indicative prices.",
    configurator: "Tick what you need and see which package fits.",
    packages: "Ready scopes for a website and a store, with indicative prices.",
    analytics: "First see where visitors give up, then decide what to change.",
    seo: "When the store is hard to find in search engines.",
    roi: "Use your own numbers to see how much time the manual work takes and whether a change is worth it.",
    finder: "Compare your processes and see which one to automate first.",
    automation: "What the automation includes and where a person decides.",
    integrations: "A connection between the store, the warehouse, accounting and the CRM.",
    data_integration: "Questions that show whether your data and systems are ready to be connected.",
    patterns: "The ways to connect systems and when each one fits.",
    security: "A review and improvements to the speed and security of a live website.",
    observability: "A short self-assessment: would you notice in time when something stops?",
    care_plans: "What the monthly support covers and what it does not.",
    maintenance: "For a live store on Shopify or WooCommerce.",
  },
};

export const goalTexts: Record<Locale, GoalTexts> = { bg, en };
