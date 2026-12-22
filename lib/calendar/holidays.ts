import { addDays, weekday } from "./dates";

// 「관공서의 공휴일에 관한 규정」(2026.4.30. 개정)에 따라 공휴일과 대체공휴일을 계산한다.
// 음력 명절과 선거일은 규칙으로 구할 수 없어 표로 둔다. 2031년부터는 이 표에 더해야 한다.
const LUNAR: Record<number, { seollal: string; buddha: string; chuseok: string }> = {
  2026: { seollal: "02-17", buddha: "05-24", chuseok: "09-25" },
  2027: { seollal: "02-07", buddha: "05-13", chuseok: "09-15" },
  2028: { seollal: "01-27", buddha: "05-02", chuseok: "10-03" },
  2029: { seollal: "02-13", buddha: "05-20", chuseok: "09-22" },
  2030: { seollal: "02-03", buddha: "05-09", chuseok: "09-12" },
};
// 임시공휴일이 발표되면 여기에 더한다.
const EXTRA: Record<string, string> = { "2026-06-03": "지방선거", "2028-04-12": "국회의원선거" };

type Rule = { name: string; days: string[]; substitute: "weekend" | "sunday" | null };

function holidaysOf(year: number): Record<string, string> {
  const d = (md: string) => `${year}-${md}`;
  const around = (md: string) => [addDays(d(md), -1), d(md), addDays(d(md), 1)];
  const lunar = LUNAR[year];
  const rules: Rule[] = [
    { name: "신정", days: [d("01-01")], substitute: null },
    { name: "삼일절", days: [d("03-01")], substitute: "weekend" },
    { name: "노동절", days: [d("05-01")], substitute: "weekend" },
    { name: "어린이날", days: [d("05-05")], substitute: "weekend" },
    { name: "현충일", days: [d("06-06")], substitute: null },
    { name: "제헌절", days: [d("07-17")], substitute: "weekend" },
    { name: "광복절", days: [d("08-15")], substitute: "weekend" },
    { name: "개천절", days: [d("10-03")], substitute: "weekend" },
    { name: "한글날", days: [d("10-09")], substitute: "weekend" },
    { name: "성탄절", days: [d("12-25")], substitute: "weekend" },
    ...(lunar
      ? ([
          { name: "설날", days: around(lunar.seollal), substitute: "sunday" },
          { name: "부처님오신날", days: [d(lunar.buddha)], substitute: "weekend" },
          { name: "추석", days: around(lunar.chuseok), substitute: "sunday" },
        ] as Rule[])
      : []),
  ];
  rules.sort((a, b) => a.days[0].localeCompare(b.days[0]));

  const result: Record<string, string> = {};
  for (const [date, name] of Object.entries(EXTRA)) if (date.startsWith(`${year}-`)) result[date] = name;
  const clashes: string[] = []; // 대체공휴일이 필요한 마지막 날
  for (const rule of rules) {
    let clash = false;
    rule.days.forEach((day, i) => {
      const dow = weekday(day);
      if (rule.substitute && (dow === 0 || (dow === 6 && rule.substitute === "weekend") || (result[day] && dow !== 6))) clash = true;
      const name = rule.days.length === 3 && i !== 1 ? `${rule.name} 연휴` : rule.name;
      result[day] = result[day] ? `${result[day]}, ${name}` : name;
    });
    if (clash) clashes.push(rule.days.at(-1)!);
  }
  for (const last of clashes) {
    let day = addDays(last, 1);
    while (result[day] || weekday(day) === 0 || weekday(day) === 6) day = addDays(day, 1);
    result[day] = "대체공휴일";
  }
  return result;
}

const cache = new Map<number, Record<string, string>>();
export function holidayName(date: string): string | undefined {
  const year = Number(date.slice(0, 4));
  if (!cache.has(year)) cache.set(year, holidaysOf(year));
  return cache.get(year)![date];
}
