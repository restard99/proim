// 서버(UTC)와 상관없이 한국 날짜를 쓴다.
const DATE = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });
const DATE_TIME = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" });

export const kstDate = (iso: string) => DATE.format(new Date(iso)).replaceAll("-", ".");
export const kstToday = () => DATE.format(new Date());
export const kstNow = () => TIME.format(new Date()); // "HH:MM"
export const kstDateTime = (iso: string) => DATE_TIME.format(new Date(iso));
