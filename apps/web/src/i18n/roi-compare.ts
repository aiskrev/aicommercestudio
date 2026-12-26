import type { Locale } from "@/i18n/config";
import type { BreakEvenReason, DifferenceKey, RoiComparison, VariantKind } from "@/lib/roi-compare";

interface RoiCompareTexts {
  breakEven: {
    title: string;
    lead: string;
    volume: string;
    period: string;
    above: string;
    exact: string;
    below: string;
    noVolume: string;
    formulaTitle: string;
    formula: string;
    formulaKeys: string;
    check: string;
    share: string;
    constant: string;
    reasons: Record<BreakEvenReason, string>;
  };
  comparison: {
    title: string;
    lead: string;
    open: string;
    close: string;
    needsA: string;
    shared: string;
    a: string;
    b: string;
    kind: string;
    kindNone: string;
    kinds: Record<VariantKind, string>;
    fieldsB: string;
    fieldsBText: string;
    copy: string;
    copied: string;
    missing: string;
    tableTitle: string;
    metric: string;
    difference: string;
    rows: Record<DifferenceKey | "breakEven", string>;
    hours: string;
    months: string;
    tasks: string;
    none: string;
    outcome: Record<RoiComparison["outcome"], string>;
    withoutAi: string;
    capacity: string;
    estimate: string;
  };
}

const bg: RoiCompareTexts = {
  breakEven: {
    title: "При какъв обем се изплаща?",
    lead: "Най-малкият брой задачи, при който спестяванията покриват всички разходи за избрания период.",
    volume: "{volume} задачи на месец",
    period: "Това са {total} задачи за {months} месеца.",
    above: "Въвели сте {entered} на месец: с {difference} над прага.",
    exact: "Въвели сте {entered} на месец: точно колкото е прагът.",
    below: "Въвели сте {entered} на месец: до прага не достигат {difference}.",
    noVolume: "Въведете задачите си на месец, за да видите дали стигат.",
    formulaTitle: "Как е сметнато",
    formula: "({investment} / {months} + {running}) / {saving} = {exact}, закръглено нагоре: {volume}",
    formulaKeys: "Еднократни разходи, разделени на месеците, плюс месечните разходи; всичко, разделено на реалното спестяване от една задача.",
    check: "Проверка: при {volume} задачи нетният ефект за {months} месеца е {net}, а при {before} е {netBefore}.",
    share: "Освободеното време само по себе си не е спестен разход. Смятаме само дела, който сте посочили: {share}%.",
    constant: "Месечните разходи са приети за еднакви при всеки обем. Ако плащате на брой задачи, прагът ще е по-висок.",
    reasons: {
      no_coverage: "Няма такъв обем: посочили сте, че автоматизацията поема 0% от задачите.",
      no_time_saved: "Няма такъв обем: прегледът и изключенията отнемат толкова време, колкото се спестява, или повече. По-големият обем не помага.",
      no_realization: "Няма такъв обем: посочили сте, че освободеното време не намалява разходи (0%). Ползата може да е друга, например по-бърза работа, но не и в пари.",
      above_limit: "Нужни са над {max} задачи на месец, колкото е най-големият обем в калкулатора. При тези разходи решението не се изплаща за {months} месеца.",
    },
  },
  comparison: {
    title: "Сравнете два варианта",
    lead: "Например правила без AI срещу AI с преглед от човек. И двата варианта се смятат за същия процес, период и дял на реалните спестявания.",
    open: "Добавете втори вариант",
    close: "Скрийте сравнението",
    needsA: "Попълнете калкулатора по-горе. Той е вариант А.",
    shared: "Общо за двата варианта",
    a: "Вариант А",
    b: "Вариант Б",
    kind: "Вид решение: {variant}",
    kindNone: "Без избор",
    kinds: { rules: "Правила без AI", ai_review: "AI с преглед от човек", integration: "Готова интеграция", other: "Друго решение" },
    fieldsB: "Вариант Б: вашите стойности",
    fieldsBText: "Вариант А е изчислението по-горе. Тук въведете само това, което е различно при втория вариант.",
    copy: "Копирайте стойностите от вариант А",
    copied: "Стойностите от вариант А са копирани. Променете различните.",
    missing: "Попълнете всички полета на вариант Б, за да видите сравнението.",
    tableTitle: "Сравнение за {months} месеца",
    metric: "Показател",
    difference: "Разлика (Б − А)",
    rows: {
      hoursReleased: "Освободени часове на месец",
      realizedSavings: "Реални спестявания на месец",
      investment: "Еднократни разходи",
      runningCosts: "Месечни разходи",
      netMonthly: "Нетен ефект на месец",
      netHorizon: "Нетен ефект за {months} месеца",
      paybackMonths: "Срок на откупуване",
      breakEven: "Задачи на месец, за да се изплати",
    },
    hours: "{n} ч",
    months: "{n} мес.",
    tasks: "{n}",
    none: "няма",
    outcome: {
      a: "Вариант А дава с {gap} по-висок нетен ефект за {months} месеца.",
      b: "Вариант Б дава с {gap} по-висок нетен ефект за {months} месеца.",
      equal: "Двата варианта дават еднакъв нетен ефект за {months} месеца. Изберете по-простия за поддръжка.",
      neither: "Нито един от вариантите не се изплаща за {months} месеца при тези стойности. Може да е по-добре да опростите процеса или да го оставите както е.",
    },
    withoutAi: "При тези стойности вариантът без AI е достатъчен.",
    capacity: "Освободените часове са капацитет, а не спестени пари. В нетния ефект влиза само делът, който сте посочили.",
    estimate: "Това е ориентировъчно изчисление по вашите числа, а не оферта или обещание за резултат.",
  },
};

const en: RoiCompareTexts = {
  breakEven: {
    title: "At what volume does it pay back?",
    lead: "The smallest number of tasks at which the savings cover all costs for the chosen period.",
    volume: "{volume} tasks per month",
    period: "That is {total} tasks over {months} months.",
    above: "You entered {entered} per month: {difference} above the threshold.",
    exact: "You entered {entered} per month: exactly the threshold.",
    below: "You entered {entered} per month: {difference} short of the threshold.",
    noVolume: "Enter your tasks per month to see whether they are enough.",
    formulaTitle: "How it is calculated",
    formula: "({investment} / {months} + {running}) / {saving} = {exact}, rounded up: {volume}",
    formulaKeys: "One-time costs divided by the months, plus the monthly costs; all divided by the real saving from one task.",
    check: "Check: with {volume} tasks the net effect over {months} months is {net}, and with {before} it is {netBefore}.",
    share: "Released time alone is not a saved cost. We count only the share you chose: {share}%.",
    constant: "The monthly costs are taken as the same at any volume. If you pay per task, the threshold will be higher.",
    reasons: {
      no_coverage: "There is no such volume: you stated that the automation takes over 0% of the tasks.",
      no_time_saved: "There is no such volume: review and exceptions take as much time as is saved, or more. A larger volume does not help.",
      no_realization: "There is no such volume: you stated that the released time does not reduce costs (0%). The benefit may be different, such as faster work, but not in money.",
      above_limit: "It would take more than {max} tasks per month, the largest volume in the calculator. At these costs the solution does not pay back in {months} months.",
    },
  },
  comparison: {
    title: "Compare two options",
    lead: "For example rules without AI against AI with human review. Both options are calculated for the same process, period and share of real savings.",
    open: "Add a second option",
    close: "Hide the comparison",
    needsA: "Fill in the calculator above. It is option A.",
    shared: "The same for both options",
    a: "Option A",
    b: "Option B",
    kind: "Kind of solution: {variant}",
    kindNone: "Not chosen",
    kinds: { rules: "Rules without AI", ai_review: "AI with human review", integration: "Ready-made integration", other: "Another solution" },
    fieldsB: "Option B: your values",
    fieldsBText: "Option A is the calculation above. Here enter only what is different in the second option.",
    copy: "Copy the values from option A",
    copied: "The values of option A are copied. Change the ones that differ.",
    missing: "Fill in all fields of option B to see the comparison.",
    tableTitle: "Comparison over {months} months",
    metric: "Measure",
    difference: "Difference (B − A)",
    rows: {
      hoursReleased: "Released hours per month",
      realizedSavings: "Real savings per month",
      investment: "One-time costs",
      runningCosts: "Monthly costs",
      netMonthly: "Net effect per month",
      netHorizon: "Net effect over {months} months",
      paybackMonths: "Payback period",
      breakEven: "Tasks per month needed to pay back",
    },
    hours: "{n} h",
    months: "{n} mo.",
    tasks: "{n}",
    none: "none",
    outcome: {
      a: "Option A gives a net effect that is {gap} higher over {months} months.",
      b: "Option B gives a net effect that is {gap} higher over {months} months.",
      equal: "Both options give the same net effect over {months} months. Choose the one that is simpler to maintain.",
      neither: "Neither option pays back in {months} months with these values. It may be better to simplify the process or leave it as it is.",
    },
    withoutAi: "With these values the option without AI is enough.",
    capacity: "Released hours are capacity, not saved money. The net effect includes only the share you chose.",
    estimate: "This is an indicative calculation from your figures, not an offer or a promise of a result.",
  },
};

export const roiCompareTexts: Record<Locale, RoiCompareTexts> = { bg, en };
