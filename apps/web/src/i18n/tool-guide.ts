import type { Locale } from "@/i18n/config";
import type { GuideGoal, GuideKnown, GuideResult } from "@/lib/tool-guide";
import type { ToolKey } from "@/lib/tools";

interface ToolGuideTexts {
  title: string;
  lead: string;
  skip: string;
  goal: { legend: string; options: Record<GuideGoal, string> };
  known: { legend: string; options: Record<GuideKnown, string> };
  result: { legend: string; options: Record<GuideResult, string> };
  submit: string;
  recommendation: string;
  why: string;
  basis: string;
  noAnswers: string;
  otherResult: string;
  general: string;
  time: string;
  minutes: string;
  needs: string;
  output: string;
  open: string;
  alternatives: string;
  announce: string;
  all: string;
  empty: string;
  contact: string;
  tools: Record<ToolKey, { why: string; needs: string }>;
}

const practice = {
  bg: "Отговори с избор за това как работите сега. Не са нужни числа.",
  en: "Multiple-choice answers about how you work now. No figures are needed.",
};

const bg: ToolGuideTexts = {
  title: "С кой инструмент да започна?",
  lead: "Отговорете на до три въпроса и ще видите подходящ инструмент. Всеки въпрос може да се пропусне. Отговорите не се записват и не се изпращат.",
  skip: "Пропускам",
  goal: {
    legend: "Какво искате да постигнете?",
    options: {
      manual_work: "По-малко ръчна работа",
      start_ai: "Да започнем с AI",
      control_ai: "Контрол върху AI, който вече ползваме",
      shop: "По-добър онлайн магазин",
      connect: "Свързани системи и данни",
      reliability: "Системите да спират по-рядко",
      releases: "По-бързо и по-сигурно пускане на промени",
      cloud: "Ред в облака и разходите за него",
    },
  },
  known: {
    legend: "С какво разполагате?",
    options: {
      nothing: "Само с идея",
      process: "С конкретен процес",
      numbers: "С числа за обем, време и разходи",
      system: "С работеща система",
    },
  },
  result: {
    legend: "Какво ви трябва накрая?",
    options: {
      direction: "Посока откъде да започнем",
      money: "Ефект и разходи в пари",
      plan: "План или схема",
      check: "Оценка на сегашното състояние",
    },
  },
  submit: "Покажете препоръка",
  recommendation: "Започнете с „{tool}“",
  why: "Защо",
  basis: "Избрахте: {answers}.",
  noAnswers: "Пропуснахте въпросите, затова това е добро начало в общия случай.",
  otherResult: "За тази цел нямаме инструмент, който дава точно „{result}“. Този е най-близкият.",
  general: "Инструментите за тази цел в момента не са достъпни. Това е добро начало в общия случай.",
  time: "Време",
  minutes: "около {n} мин",
  needs: "Какво ще ви трябва",
  output: "Какво ще получите",
  open: "Към инструмента",
  alternatives: "Други подходящи",
  announce: "Препоръка: {tool}",
  all: "Вижте всички инструменти ({count})",
  empty: "В момента няма достъпен инструмент. Опишете ни какво искате да постигнете и ще ви отговорим лично.",
  contact: "Пишете ни",
  tools: {
    advisor: { why: "Описвате един процес със свои думи и получавате предложение какво да се автоматизира и къде решава човек.", needs: "Описание на процеса, приблизителен обем, размер на екипа и програмите, които ползвате." },
    readiness: { why: "Показва дали фирмата е готова за AI, какво пречи и кои три неща да направите първо.", needs: "Отговори на 12 въпроса. Не са нужни числа." },
    team: { why: "Подбирате AI агенти за работата си и виждате схема с одобренията и ориентировъчни разходи.", needs: "Отрасъл, размер на фирмата, отдел, основен проблем и месечен обем." },
    roi: { why: "Пресмята ефекта в пари само от вашите числа и показва формулите.", needs: "Задачи на месец, минути за задача, цена на час, какъв дял ще се автоматизира и очакваните разходи." },
    finder: { why: "Сравнява няколко процеса и показва кой е най-лесен за начало.", needs: "От един до пет процеса и оценка на всеки по десет критерия." },
    solution: { why: "Стъпка по стъпка подрежда цел, процес и системи в схема, която можете да обсъдите с екипа.", needs: "Цел, процес, системите за свързване и вида на данните." },
    agents: { why: "Показва какво прави всеки агент, какви са границите му и къде е нужен човек.", needs: "Нищо предварително. Разглеждате каталог." },
    cloud_maturity: { why: "Проверява как са подредени достъпът, мрежата, устойчивостта и разходите в облака.", needs: practice.bg },
    devops_maturity: { why: "Проверява как стига една промяна от разработката до клиентите и къде има риск.", needs: "Отговори с избор за това как работите сега. Измерените стойности са по желание." },
    observability: { why: "Проверява дали научавате за проблем преди клиентите и колко бързо се възстановявате.", needs: practice.bg },
    ecommerce_architecture: { why: "Преглежда магазина от каталога до поръчките и отделя настройките от работата за програмист.", needs: practice.bg },
    data_integration: { why: "Проверява дали данните и връзките между системите са готови за автоматизация и AI.", needs: practice.bg },
    ai_governance: { why: "Показва какви правила и проверки липсват около AI: данни, човешки контрол и проследимост.", needs: practice.bg },
    ai_ops_readiness: { why: "Проверява дали работещите AI агенти се следят, оценяват и спират безопасно.", needs: practice.bg },
    finops: { why: "Проверява дали разходите за облак и AI са разпределени, планирани и под контрол. Не пресмята суми.", needs: practice.bg },
  },
};

const en: ToolGuideTexts = {
  title: "Which tool should I start with?",
  lead: "Answer up to three questions and see a suitable tool. You can skip any of them. Your answers are not saved or sent.",
  skip: "Skip",
  goal: {
    legend: "What do you want to achieve?",
    options: {
      manual_work: "Less manual work",
      start_ai: "Start with AI",
      control_ai: "Control over the AI we already use",
      shop: "A better online store",
      connect: "Connected systems and data",
      reliability: "Systems that fail less often",
      releases: "Faster and safer releases",
      cloud: "Order in the cloud and its costs",
    },
  },
  known: {
    legend: "What do you have now?",
    options: {
      nothing: "Only an idea",
      process: "A specific process",
      numbers: "Figures for volume, time and costs",
      system: "A working system",
    },
  },
  result: {
    legend: "What do you need in the end?",
    options: {
      direction: "Where to start",
      money: "Effect and costs in money",
      plan: "A plan or a diagram",
      check: "An assessment of where we are",
    },
  },
  submit: "Show a recommendation",
  recommendation: "Start with “{tool}”",
  why: "Why",
  basis: "You chose: {answers}.",
  noAnswers: "You skipped the questions, so this is a good start in general.",
  otherResult: "For this goal we have no tool that gives exactly “{result}”. This one is the closest.",
  general: "The tools for this goal are not available right now. This is a good start in general.",
  time: "Time",
  minutes: "about {n} min",
  needs: "What you will need",
  output: "What you will get",
  open: "Open the tool",
  alternatives: "Also suitable",
  announce: "Recommendation: {tool}",
  all: "See all tools ({count})",
  empty: "No tool is available right now. Tell us what you want to achieve and we will answer you personally.",
  contact: "Write to us",
  tools: {
    advisor: { why: "You describe one process in your own words and get a proposal for what to automate and where a person decides.", needs: "A description of the process, the approximate volume, the team size and the software you use." },
    readiness: { why: "Shows whether the company is ready for AI, what stands in the way and which three things to do first.", needs: "Answers to 12 questions. No figures are needed." },
    team: { why: "You pick AI agents for your work and see a diagram with the approvals and indicative costs.", needs: "Industry, company size, department, main problem and monthly volume." },
    roi: { why: "Calculates the effect in money from your figures only and shows the formulas.", needs: "Tasks per month, minutes per task, cost per hour, the share to automate and the expected costs." },
    finder: { why: "Compares several processes and shows which one is the easiest to start with.", needs: "One to five processes, each rated on ten criteria." },
    solution: { why: "Step by step it puts the goal, the process and the systems into a diagram you can discuss with your team.", needs: "A goal, a process, the systems to connect and the kind of data." },
    agents: { why: "Shows what each agent does, where its limits are and where a person is needed.", needs: "Nothing in advance. You browse a catalogue." },
    cloud_maturity: { why: "Checks how access, network, resilience and costs are organised in the cloud.", needs: practice.en },
    devops_maturity: { why: "Checks how a change gets from development to your customers and where the risk is.", needs: "Multiple-choice answers about how you work now. Measured values are optional." },
    observability: { why: "Checks whether you learn about a problem before your customers do and how fast you recover.", needs: practice.en },
    ecommerce_architecture: { why: "Reviews the store from the catalogue to the orders and separates settings from development work.", needs: practice.en },
    data_integration: { why: "Checks whether the data and the connections between systems are ready for automation and AI.", needs: practice.en },
    ai_governance: { why: "Shows which rules and checks around AI are missing: data, human control and traceability.", needs: practice.en },
    ai_ops_readiness: { why: "Checks whether the AI agents you run are monitored, evaluated and can be stopped safely.", needs: practice.en },
    finops: { why: "Checks whether cloud and AI costs are allocated, planned and under control. It does not calculate amounts.", needs: practice.en },
  },
};

export const toolGuideTexts: Record<Locale, ToolGuideTexts> = { bg, en };
