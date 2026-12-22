import Link from "next/link";
import { FILTERS, type Filter } from "@/lib/calendar/queries";
import { DAY_NAMES, addDays, addMonths, dayLabel, dotted, monthDays, shortDayLabel, startOfWeek, weekday } from "@/lib/calendar/dates";
import { SCOPES, eventHref, layoutBars, layoutBlocks, whenLabel, type Bar, type Occurrence } from "@/lib/calendar/events";
import { holidayName } from "@/lib/calendar/holidays";

export const VIEWS = { day: "일간", week: "주간", month: "월간", list: "목록" } as const;
export type View = keyof typeof VIEWS;
const LANES = 4; // 월간에서 하루에 보여줄 줄 수

export function viewRange(view: View, date: string): { from: string; to: string } {
  if (view === "day") return { from: date, to: date };
  if (view === "week") return { from: startOfWeek(date), to: addDays(startOfWeek(date), 6) };
  if (view === "list") return { from: `${date.slice(0, 7)}-01`, to: addDays(addMonths(`${date.slice(0, 7)}-01`, 1), -1) };
  const days = monthDays(date);
  return { from: days[0], to: days[days.length - 1] };
}

const isRed = (date: string) => weekday(date) === 0 || Boolean(holidayName(date));

function EventBar({ bar, row }: { bar: Bar; row: number }) {
  const { event } = bar;
  const color = SCOPES[event.scope];
  const solid = !event.startTime || bar.start !== bar.end;
  return (
    <Link
      href={eventHref(bar)}
      className="gw-ev"
      style={{ gridColumn: `${bar.col + 1} / span ${bar.span}`, gridRow: row, background: solid ? color.color : color.soft, color: solid ? "white" : "var(--color-inktext)" }}
      title={`${SCOPES[event.scope].label} · ${whenLabel(bar)} · ${event.title}`}
    >
      {!solid && <span className="gw-ev-time" style={{ color: color.color }}>{event.startTime}</span>}
      {event.title}
    </Link>
  );
}

function MonthView({ date, today, occurrences, worklogs, hrefFor }: { date: string; today: string; occurrences: Occurrence[]; worklogs: Record<string, string>; hrefFor: (view: View, date: string) => string }) {
  const days = monthDays(date);
  const month = date.slice(0, 7);
  return (
    <div className="gw-month">
      <div className="gw-week-head">
        {DAY_NAMES.map((d, i) => (
          <div key={d} className={i === 0 ? "text-[#d92d20]" : ""}>
            {d}
          </div>
        ))}
      </div>
      {Array.from({ length: days.length / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7)).map((week) => {
        const bars = layoutBars(occurrences, week);
        return (
          <div key={week[0]} className="gw-week">
            {week.map((d, i) => (
              <Link key={d} href={`/schedule/write?date=${d}`} prefetch={false} data-date={d} className="gw-week-bg" style={{ gridColumn: i + 1 }} tabIndex={-1} aria-hidden="true" title="이 날짜에 일정 등록" />
            ))}
            {week.map((d, i) => (
              <div key={d} className="gw-week-date" style={{ gridColumn: i + 1 }}>
                <Link
                  href={hrefFor("day", d)}
                  aria-label={`${dayLabel(d)} 일간 보기`}
                  aria-current={d === today ? "date" : undefined}
                  className={`gw-cal-num pointer-events-auto shrink-0 ${d === today ? "on" : isRed(d) ? "text-[#d92d20]" : ""} ${d.slice(0, 7) !== month ? "opacity-45" : ""}`}
                >
                  {Number(d.slice(8))}
                </Link>
                {holidayName(d) && <span className="min-w-0 truncate text-[11.5px] text-[#d92d20]">{holidayName(d)}</span>}
                {worklogs[d] && (
                  <span className="ml-auto hidden shrink-0 text-[11px] text-muted sm:inline" title="업무일지를 쓴 날">
                    일지
                  </span>
                )}
              </div>
            ))}
            {bars.filter((b) => b.lane < LANES).map((b) => (
              <EventBar key={`${b.event.id}${b.start}`} bar={b} row={b.lane + 2} />
            ))}
            {week.map((d, i) => {
              const hidden = bars.filter((b) => b.lane >= LANES && b.col <= i && b.col + b.span > i).length;
              return (
                hidden > 0 && (
                  <Link key={d} href={hrefFor("day", d)} className="gw-more" style={{ gridColumn: i + 1, gridRow: LANES + 2 }}>
                    +{hidden}개
                  </Link>
                )
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function TimeView({ days, today, now, occurrences, hrefFor }: { days: string[]; today: string; now: string; occurrences: Occurrence[]; hrefFor: (view: View, date: string) => string }) {
  const bars = layoutBars(occurrences.filter((o) => !o.event.startTime || o.start !== o.end), days);
  const blocks = days.map((d) => layoutBlocks(occurrences, d));
  const all = blocks.flat();
  const startHour = Math.min(7, ...all.map((b) => Math.floor(b.top / 60)));
  const endHour = Math.max(20, ...all.map((b) => Math.ceil(b.bottom / 60)));
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const HOUR = 48;
  const y = (min: number) => ((min - startHour * 60) / 60) * HOUR;
  const nowMin = Number(now.slice(0, 2)) * 60 + Number(now.slice(3, 5));
  const columns = { gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className="overflow-x-auto">
      <div className={`gw-time ${days.length > 1 ? "min-w-[760px]" : ""}`}>
        <div className="grid border-b border-mist" style={columns}>
          <div className="px-2 py-3 text-center text-[13px] text-muted">시간</div>
          {days.map((d) => (
            <div key={d} className="border-l border-mist px-1 py-2 text-center text-sm">
              <Link href={hrefFor("day", d)} aria-current={d === today ? "date" : undefined} className={`inline-block rounded-full px-2.5 py-0.5 font-semibold ${d === today ? "bg-inktext text-white" : isRed(d) ? "text-[#d92d20]" : ""}`}>
                {shortDayLabel(d)}
              </Link>
              {holidayName(d) && <span className="block truncate text-xs text-[#d92d20]">{holidayName(d)}</span>}
            </div>
          ))}
        </div>
        <div className="grid border-b border-mist" style={columns}>
          <div className="px-1 py-2 text-center text-[13px] text-muted">종일</div>
          <div className="relative grid min-h-9 gap-y-0.5 border-l border-mist py-1.5" style={{ gridColumn: "2 / -1", gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, gridAutoRows: "22px" }}>
            <div className="absolute inset-0 flex">
              {days.map((d) => (
                <Link key={d} href={`/schedule/write?date=${d}`} prefetch={false} data-date={d} data-allday="true" className="flex-1 hover:bg-salt" tabIndex={-1} aria-hidden="true" title={`${shortDayLabel(d)} 종일 일정 등록`} />
              ))}
            </div>
            {bars.map((b) => (
              <EventBar key={`${b.event.id}${b.start}`} bar={b} row={b.lane + 1} />
            ))}
          </div>
        </div>
        <div className="grid" style={columns}>
          <div className="relative" style={{ height: hours.length * HOUR }}>
            {hours.map((h, i) => (
              <span key={h} className="absolute right-2 text-xs tabular-nums text-muted" style={{ top: i * HOUR + 3 }}>
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map((d, i) => (
            <div key={d} className="relative border-l border-mist">
              {hours
                .flatMap((h) => [`${String(h).padStart(2, "0")}:00`, `${String(h).padStart(2, "0")}:30`])
                .map((time) => (
                  <Link
                    key={time}
                    href={`/schedule/write?date=${d}&time=${time}`}
                    prefetch={false}
                    data-date={d}
                    data-time={time}
                    className="gw-hour"
                    style={{ height: HOUR / 2 }}
                    tabIndex={-1}
                    aria-hidden="true"
                    title={`${shortDayLabel(d)} ${time}에 일정 등록`}
                  />
                ))}
              {d === today && nowMin >= startHour * 60 && nowMin <= endHour * 60 && <i className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-inktext" style={{ top: y(nowMin) }} />}
              {blocks[i].map((b) => {
                const color = SCOPES[b.event.scope];
                return (
                  <Link
                    key={`${b.event.id}${b.start}`}
                    href={eventHref(b)}
                    className="gw-block"
                    title={`${color.label} · ${whenLabel(b)} · ${b.event.title}`}
                    style={{
                      top: y(b.top) + 1,
                      height: y(b.bottom) - y(b.top) - 2,
                      left: `calc(${(b.index / b.count) * 100}% + 2px)`,
                      width: `calc(${100 / b.count}% - 4px)`,
                      background: color.soft,
                      borderColor: color.color,
                    }}
                  >
                    <b className="font-semibold">{b.event.title}</b>
                    <span className="block text-muted">
                      {b.event.startTime} ~ {b.event.endTime}
                      {b.event.place && ` · ${b.event.place}`}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ListView({ from, occurrences }: { from: string; occurrences: Occurrence[] }) {
  if (occurrences.length === 0) return <p className="border-y border-mist py-16 text-center text-sm text-muted">이 달에 등록된 일정이 없습니다.</p>;
  const groups = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    const day = o.start < from ? from : o.start; // 지난달에 시작한 일정은 1일에 보여준다
    groups.set(day, [...(groups.get(day) ?? []), o]);
  }
  return (
    <ul className="border-t border-inktext">
      {[...groups].map(([day, list]) => (
        <li key={day} className="grid gap-x-4 border-b border-mist py-2.5 sm:grid-cols-[120px_minmax(0,1fr)]">
          <span className={`px-2 py-1.5 text-sm font-semibold tabular-nums ${isRed(day) ? "text-[#d92d20]" : ""}`}>{shortDayLabel(day)}</span>
          <ul>
            {list.map((o) => (
              <li key={`${o.event.id}${o.start}`}>
                <Link href={eventHref(o)} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-md px-2 py-1.5 text-sm hover:bg-salt">
                  <span className="shrink-0 text-xs font-semibold" style={{ color: SCOPES[o.event.scope].color }}>
                    {SCOPES[o.event.scope].label}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{o.event.title}</span>
                  <span className="text-xs text-muted">
                    {o.start === o.end ? (o.event.startTime ? `${o.event.startTime} ~ ${o.event.endTime}` : "종일") : whenLabel(o)}
                    {o.event.place && ` · ${o.event.place}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function CalendarBoard({
  filter,
  view,
  date,
  today,
  now,
  occurrences,
  worklogs,
}: {
  filter: Filter;
  view: View;
  date: string;
  today: string;
  now: string;
  occurrences: Occurrence[] | null;
  worklogs: Record<string, string>;
}) {
  const base = filter === "all" ? "/schedule" : `/schedule/${filter}`;
  const hrefFor = (v: View, d: string) => `${base}?view=${v}&date=${d}`;
  const { from, to } = viewRange(view, date);
  const step = (n: number) => (view === "day" ? addDays(date, n) : view === "week" ? addDays(date, n * 7) : addMonths(`${date.slice(0, 7)}-01`, n));
  const title = view === "day" ? dayLabel(date) : view === "week" ? `${dotted(from)} ~ ${dotted(from.slice(0, 4) === to.slice(0, 4) ? to.slice(5) : to)}` : dotted(date.slice(0, 7));
  const unit = view === "day" ? "날" : view === "week" ? "주" : "달";
  const shown = occurrences ?? [];

  return (
    <div className="gw-page">
      <h1 className="gw-page-title">{FILTERS[filter]}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <nav className="flex gap-1.5" aria-label="보기 방식">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={hrefFor(v, date)} className="gw-pill" aria-current={v === view ? "true" : undefined}>
              {VIEWS[v]}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:mx-auto">
          <Link href={hrefFor(view, step(-1))} className="gw-round" aria-label={`이전 ${unit}`}>
            ‹
          </Link>
          <p className="min-w-24 whitespace-nowrap text-center text-base font-bold tabular-nums sm:text-lg">{title}</p>
          <Link href={hrefFor(view, step(1))} className="gw-round" aria-label={`다음 ${unit}`}>
            ›
          </Link>
          <Link href={hrefFor(view, today)} className="gw-pill whitespace-nowrap">
            오늘
          </Link>
        </div>
        <Link href={`/schedule/write?date=${date}`} className="gw-btn gw-btn-main lg:hidden">
          일정등록
        </Link>
        <ul className="hidden gap-3 text-xs text-muted lg:flex" aria-label="색 구분">
          {Object.values(SCOPES).map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      {occurrences === null && (
        <p className="mt-4 text-sm text-crimsond" role="alert">
          일정을 불러오지 못했습니다. 새로고침해 주세요.
        </p>
      )}
      <div className="mt-4">
        {view === "month" && <MonthView date={date} today={today} occurrences={shown} worklogs={worklogs} hrefFor={hrefFor} />}
        {view === "week" && <TimeView days={Array.from({ length: 7 }, (_, i) => addDays(from, i))} today={today} now={now} occurrences={shown} hrefFor={hrefFor} />}
        {view === "day" && <TimeView days={[date]} today={today} now={now} occurrences={shown} hrefFor={hrefFor} />}
        {view === "list" && occurrences && <ListView from={from} occurrences={shown} />}
      </div>
    </div>
  );
}
