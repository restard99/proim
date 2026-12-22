"use client";

import { useState, useTransition } from "react";
import {
  getSalesDashboardMonth,
  getSalesDashboardTrend,
  type SalesDashboardMonth,
  type SalesDashboardTrend,
} from "@/app/actions/executive-seomdeulchae-sales";
import { ReportTitle } from "@/components/executive/ReportTitle";

const MUSEUM = "박물관"; // 별도 법인(증도태평소금전시장)이라 기본 합계에서 뺀다
const UNITS = [
  { name: "소금가게", color: "#071a3d" },
  { name: "택배/쇼핑몰", color: "#1766e8" },
  { name: "소금항카페", color: "#9fd0ff" },
  { name: "해양힐링센터", color: "#2e9592" },
  { name: "소금아이스크림", color: "#8f7ae0" },
  { name: "카라반", color: "#e0a030" },
  { name: MUSEUM, color: "#98a2ad" },
];

const won = (n: number) => Math.round(n).toLocaleString("ko-KR");
const share = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "-");
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

function short(n: number) {
  if (n >= 1e8) return `${Number((n / 1e8).toFixed(2))}억`;
  if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString("ko-KR")}만`;
  return won(n);
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].find((s) => v / p <= s) ?? 10;
  return step * p;
}

type SortKey = "name" | "qty" | "net" | "discount";

export function SeomdeulchaeSalesDashboard({
  initialMonth,
  initialTrend,
  maxDate,
  minMonth,
}: {
  initialMonth: SalesDashboardMonth;
  initialTrend: SalesDashboardTrend;
  maxDate: string; // 업로드된 마지막 날짜
  minMonth: string;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [trend, setTrend] = useState(initialTrend);
  const [withMuseum, setWithMuseum] = useState(false);
  const [picked, setPicked] = useState<string[]>([]); // 비어 있으면 전체
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "net", desc: true });
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const load = (yearMonth: string) => {
    if (!yearMonth) return;
    startTransition(async () => {
      try {
        const year = yearMonth.slice(0, 4);
        const [nextMonth, nextTrend] = await Promise.all([
          getSalesDashboardMonth(yearMonth),
          year === trend.year ? Promise.resolve(trend) : getSalesDashboardTrend(year),
        ]);
        setMonth(nextMonth);
        setTrend(nextTrend);
        setLimit(20);
        setError(null);
      } catch {
        setError("조회 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
      }
    });
  };

  const available = UNITS.filter((u) => withMuseum || u.name !== MUSEUM);
  const units = available.filter((u) => picked.length === 0 || picked.includes(u.name));
  const names = new Set(units.map((u) => u.name));
  const rows = month.products.filter((p) => names.has(p.unit));
  const net = sum(rows.map((r) => r.net));
  const gross = sum(rows.map((r) => r.gross));
  const discount = sum(rows.map((r) => r.discount));

  const m = Number(month.yearMonth.slice(5, 7));
  const monthTotal = (idx: number) => sum(units.map((u) => trend.monthly[u.name]?.[idx] ?? 0));
  const prev = m > 1 ? monthTotal(m - 2) : 0;
  const dayTotals = Array.from({ length: month.daysInMonth }, (_, i) =>
    sum(units.map((u) => month.daily[u.name]?.[i] ?? 0)),
  );
  const soldDays = dayTotals.filter((v) => v !== 0).length;
  const bestDay = net > 0 ? dayTotals.indexOf(Math.max(...dayTotals)) : -1;

  // 월 중간까지만 올라온 달은 전월 전체와 비교되므로 그 사실을 함께 적는다.
  const lastDay = Number(maxDate.slice(8, 10));
  const isPartial = month.yearMonth === maxDate.slice(0, 7) && lastDay < month.daysInMonth;

  const kpis = [
    { label: "실매출", value: `${won(net)}원`, desc: `${units.length}개 업장 합계`, strong: true },
    { label: "할인", value: `${won(discount)}원`, desc: `총매출 ${short(gross)}원의 ${share(discount, gross)}` },
    {
      label: "전월 대비",
      value: prev > 0 ? `${net >= prev ? "+" : ""}${(((net - prev) / prev) * 100).toFixed(1)}%` : "-",
      desc:
        prev > 0
          ? `${m - 1}월 전체 ${short(prev)}원${isPartial ? ` · 이 달은 ${lastDay}일까지` : ""}`
          : "비교할 전월 데이터 없음",
    },
    { label: "하루 평균", value: soldDays ? `${won(net / soldDays)}원` : "-", desc: `매출이 있는 ${soldDays}일 기준` },
    {
      label: "가장 많이 판 날",
      value: bestDay >= 0 ? `${m}월 ${bestDay + 1}일` : "-",
      desc: bestDay >= 0 ? `${won(dayTotals[bestDay])}원` : "",
    },
  ];

  const merged = new Map<string, { code: string; name: string; qty: number; net: number; discount: number; units: string[] }>();
  for (const r of rows) {
    const found = merged.get(r.code);
    if (found) {
      found.qty += r.qty;
      found.net += r.net;
      found.discount += r.discount;
      found.units.push(r.unit);
    } else merged.set(r.code, { code: r.code, name: r.name, qty: r.qty, net: r.net, discount: r.discount, units: [r.unit] });
  }
  const q = query.trim().toLowerCase();
  const products = [...merged.values()]
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))
    .sort((a, b) => {
      const d = sort.key === "name" ? a.name.localeCompare(b.name, "ko") : a[sort.key] - b[sort.key];
      return sort.desc ? -d : d;
    });

  const toggle = (name: string) => {
    setLimit(20);
    setPicked((prevPicked) =>
      prevPicked.includes(name) ? prevPicked.filter((n) => n !== name) : [...prevPicked, name],
    );
  };
  const sortHead = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
      className={sort.key === key ? "text-inktext" : undefined}
    >
      {label}
      {sort.key === key ? (sort.desc ? " ▾" : " ▴") : ""}
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rb-chip" aria-pressed={picked.length === 0} onClick={() => setPicked([])}>
            전체
          </button>
          {available.map((u) => (
            <button
              key={u.name}
              type="button"
              className="rb-chip"
              aria-pressed={picked.includes(u.name)}
              onClick={() => toggle(u.name)}
            >
              <i style={{ background: u.color }} />
              {u.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5 text-muted">
            <input
              type="checkbox"
              checked={withMuseum}
              onChange={(e) => {
                setWithMuseum(e.target.checked);
                if (!e.target.checked) setPicked((p) => p.filter((n) => n !== MUSEUM));
              }}
            />
            박물관 포함
          </label>
          <input
            type="month"
            aria-label="조회월"
            value={month.yearMonth}
            min={minMonth}
            max={maxDate.slice(0, 7)}
            disabled={isPending}
            onChange={(e) => load(e.target.value)}
            className="rounded-md border border-mist bg-white px-3 py-2 text-sm outline-none"
          />
        </div>
      </div>

      {error && <p className="text-sm text-crimsond">{error}</p>}
      {isPending && <p className="text-sm text-muted">불러오는 중…</p>}

      <section className="rb-kpis" aria-label="주요 지표">
        {kpis.map((k) => (
          <div key={k.label} className={k.strong ? "on" : undefined}>
            <span>{k.label}</span>
            <b>{k.value}</b>
            <small>{k.desc}</small>
          </div>
        ))}
      </section>

      <section className="rb-card">
        <ReportTitle title={`${m}월 업장별 매출 [단위: 원]`} />
        <div className="overflow-x-auto">
          <table className="grid-table min-w-[640px]">
            <thead>
              <tr>
                <th className="text-left">업장</th>
                <th>총매출</th>
                <th>할인</th>
                <th>실매출</th>
                <th>구성비</th>
                <th className="text-left">비중</th>
              </tr>
            </thead>
            <tbody>
              {units.map((u) => {
                const own = rows.filter((r) => r.unit === u.name);
                const ownNet = sum(own.map((r) => r.net));
                return (
                  <tr key={u.name}>
                    <td className="font-sans">{u.name}</td>
                    <td>{won(sum(own.map((r) => r.gross)))}</td>
                    <td>{won(sum(own.map((r) => r.discount)))}</td>
                    <td className="font-bold">{won(ownNet)}</td>
                    <td>{share(ownNet, net)}</td>
                    <td>
                      <div className="h-3 rounded bg-[#eef1f4]">
                        <div
                          className="h-3 rounded"
                          style={{ width: `${net > 0 ? Math.max(0, (ownNet / net) * 100) : 0}%`, background: u.color }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
              <tr className="total-row">
                <td className="font-sans">합계</td>
                <td>{won(gross)}</td>
                <td>{won(discount)}</td>
                <td>{won(net)}</td>
                <td>{net ? "100%" : "-"}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rb-card">
          <ReportTitle title={`${m}월 일별 매출`} />
          <StackedBars
            units={units}
            values={month.daily}
            labels={dayTotals.map((_, i) => `${i + 1}`)}
            suffix="일"
            labelEvery={2}
          />
        </section>
        <section className="rb-card">
          <ReportTitle title={`${trend.year}년 월별 매출`} />
          <StackedBars
            units={units}
            values={trend.monthly}
            labels={Array.from({ length: 12 }, (_, i) => `${i + 1}월`)}
            suffix=""
            labelEvery={1}
          />
        </section>
      </div>

      <section className="rb-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">{m}월 상품별 매출</h2>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(20);
            }}
            placeholder="상품명·코드 검색"
            aria-label="상품 검색"
            className="w-56 rounded-md border border-mist px-3 py-2 text-sm outline-none focus:border-brine"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="grid-table min-w-[640px]">
            <colgroup>
              <col style={{ width: "44%" }} />
            </colgroup>
            <thead>
              <tr>
                <th className="text-left">{sortHead("name", "상품")}</th>
                <th>{sortHead("qty", "수량")}</th>
                <th>{sortHead("net", "실매출")}</th>
                <th>구성비</th>
                <th>{sortHead("discount", "할인")}</th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 && (
                <tr>
                  <td colSpan={5} className="font-sans">
                    {q ? "조건에 맞는 상품이 없습니다." : "이 달에 업로드된 매출이 없습니다."}
                  </td>
                </tr>
              )}
              {products.slice(0, limit).map((p) => (
                <tr key={p.code}>
                  <td className="font-sans">
                    {p.name}
                    <span className="block text-xs text-muted">
                      {p.code} · {p.units.join(", ")}
                    </span>
                  </td>
                  <td>{won(p.qty)}</td>
                  <td className="font-bold">{won(p.net)}</td>
                  <td>{share(p.net, net)}</td>
                  <td>{won(p.discount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {products.length > limit && (
          <button
            type="button"
            onClick={() => setLimit((l) => l + 50)}
            className="mx-auto mt-4 block rounded-full border border-mist px-5 py-2 text-sm font-semibold"
          >
            더 보기 ({(products.length - limit).toLocaleString("ko-KR")}개 남음)
          </button>
        )}
        <p className="rb-note">
          업로드한 POS 상품별 매출 기준입니다. 과세·면세, 카드사, 시간대, 결제수단은 이 자료에 없어 표시하지 않습니다.
        </p>
      </section>
    </div>
  );
}

function StackedBars({
  units,
  values,
  labels,
  suffix,
  labelEvery,
}: {
  units: { name: string; color: string }[];
  values: Record<string, number[]>;
  labels: string[];
  suffix: string;
  labelEvery: number;
}) {
  const W = 640;
  const H = 240;
  const left = 52;
  const bottom = 26;
  const top = 10;
  const totals = labels.map((_, i) => sum(units.map((u) => Math.max(0, values[u.name]?.[i] ?? 0))));
  const max = niceMax(Math.max(...totals));
  const slot = (W - left) / labels.length;
  const y = (v: number) => H - bottom - (v / max) * (H - bottom - top);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="업장별 누적 막대 차트">
      {[0, 0.25, 0.5, 0.75, 1].map((r) => (
        <g key={r}>
          <line x1={left} x2={W} y1={y(max * r)} y2={y(max * r)} stroke={r === 0 ? "#212529" : "#eef1f4"} />
          <text x={left - 8} y={y(max * r) + 4} fontSize={12} textAnchor="end" fill="#6b7684">
            {short(max * r)}
          </text>
        </g>
      ))}
      {labels.map((label, i) => {
        const parts = units.map((u) => ({ ...u, v: Math.max(0, values[u.name]?.[i] ?? 0) })).filter((p) => p.v > 0);
        const tooltip = [`${label}${suffix} ${won(totals[i])}원`, ...parts.map((p) => `${p.name} ${won(p.v)}원`)].join("\n");
        return (
          <g key={label}>
            <title>{tooltip}</title>
            <rect x={left + i * slot} y={top} width={slot} height={H - bottom - top} fill="transparent" />
            {parts.map((p, k) => {
              const base = sum(parts.slice(0, k).map((b) => b.v));
              return (
                <rect
                  key={p.name}
                  x={left + i * slot + slot * 0.17}
                  width={slot * 0.66}
                  y={y(base + p.v)}
                  height={y(base) - y(base + p.v)}
                  fill={p.color}
                />
              );
            })}
            {i % labelEvery === 0 && (
              <text x={left + i * slot + slot / 2} y={H - 8} fontSize={12} textAnchor="middle" fill="#6b7684">
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
