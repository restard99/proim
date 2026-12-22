"use client";

import { Fragment, useState, useTransition } from "react";
import { getOkposDashboard } from "@/app/actions/okpos-sales";
import type { OkposPayRow, OkposSales } from "@/lib/yerp/okpos-sales";
import { ReportTitle } from "@/components/executive/ReportTitle";

const MUSEUM = "B38366"; // ERP상 별도 법인(증도태평소금전시장)이라 기본 합계에서 뺀다
const MALL = "B38367"; // 주문을 하루 단위로 몰아 입력해 영수증 수·객단가가 의미 없다
const SHOPS = [
  { code: "B38129", name: "소금가게", color: "#14283a" },
  { code: "B38361", name: "아이스크림 가게", color: "#8b2942" },
  { code: "B38363", name: "소금항카페", color: "#72bcb4" },
  { code: "B38365", name: "힐링스파", color: "#635181" },
  { code: "B38362", name: "카라반", color: "#d49b40" },
  { code: MALL, name: "온라인쇼핑몰", color: "#1e6b72" },
  { code: MUSEUM, name: "소금박물관", color: "#ce6847" },
];
const TAX_COLOR = "var(--rb-tax)";
const FREE_COLOR = "var(--rb-free)";

type TaxFilter = "all" | "taxed" | "free";
type SortKey = "name" | "qty" | "net" | "discount" | "vat";

const won = (n: number) => Math.round(n).toLocaleString("ko-KR");
const share = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "-");
const total = <T,>(rows: T[], pick: (r: T) => number) => rows.reduce((s, r) => s + pick(r), 0);
const toInput = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
const toYmd = (iso: string) => iso.replaceAll("-", "");

function short(n: number) {
  if (n >= 1e8) return `${Number((n / 1e8).toFixed(2))}억`;
  if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString("ko-KR")}만`;
  return won(n);
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((s) => v / p <= s) ?? 10) * p;
}

function lastMonthOf(maxDate: string) {
  const end = new Date(Date.UTC(+maxDate.slice(0, 4), +maxDate.slice(4, 6) - 1, 0));
  const to = toYmd(end.toISOString().slice(0, 10));
  return { from: `${to.slice(0, 6)}01`, to };
}

export function SeomdeulchaeSalesDashboard({ initial }: { initial: OkposSales }) {
  const [data, setData] = useState(initial);
  const [from, setFrom] = useState(toInput(initial.from));
  const [to, setTo] = useState(toInput(initial.to));
  const [withMuseum, setWithMuseum] = useState(false);
  const [picked, setPicked] = useState<string[]>([]); // 비어 있으면 전체
  const [tax, setTax] = useState<TaxFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "net", desc: true });
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const load = (period: { from: string; to: string }) => {
    setFrom(toInput(period.from));
    setTo(toInput(period.to));
    startTransition(async () => {
      try {
        const result = await getOkposDashboard(period);
        if (!result.ok) return setError(result.message);
        setData(result.data);
        setLimit(20);
        setError(null);
      } catch {
        setError("조회 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
      }
    });
  };

  const { maxDate } = data;
  const presets = [
    { label: "최근 하루", from: maxDate, to: maxDate },
    { label: "이번 달", from: `${maxDate.slice(0, 6)}01`, to: maxDate },
    { label: "지난달", ...lastMonthOf(maxDate) },
    { label: "올해", from: `${maxDate.slice(0, 4)}0101`, to: maxDate },
  ];

  const taxOk = (taxed: boolean) => tax === "all" || (tax === "taxed") === taxed;
  const available = SHOPS.filter((s) => withMuseum || s.code !== MUSEUM);
  const shops = available.filter((s) => picked.length === 0 || picked.includes(s.code));
  const codes = new Set(shops.map((s) => s.code));
  const inScope = <T extends { shop: string }>(rows: T[]) => rows.filter((r) => codes.has(r.shop));

  const days = inScope(data.days);
  const taxed = total(days.filter((d) => d.taxed), (d) => d.net);
  const free = total(days.filter((d) => !d.taxed), (d) => d.net);
  const shown = days.filter((d) => taxOk(d.taxed));
  const net = total(shown, (d) => d.net);
  const vat = total(days, (d) => d.vat);
  const discount = total(shown, (d) => d.discount);
  const billRows = inScope(data.bills).filter((b) => b.shop !== MALL);
  const bills = total(billRows, (b) => b.count);
  const billNet = total(days.filter((d) => d.shop !== MALL), (d) => d.net);
  const costs = inScope(data.costs);
  const costSales = total(costs, (c) => c.sales);
  const costAmount = total(costs, (c) => c.cost);

  const kpis = [
    { label: "실매출", value: `${won(net)}원`, desc: `할인 ${short(discount)}원`, strong: true },
    { label: "과세 매출", value: `${won(taxed)}원`, desc: `부가세 포함 · 비중 ${share(taxed, taxed + free)}` },
    { label: "면세 매출", value: `${won(free)}원`, desc: `비중 ${share(free, taxed + free)}` },
    { label: "부가세", value: `${won(vat)}원`, desc: `공급가액 ${short(taxed - vat)}원` },
    { label: "영수증", value: `${won(bills)}건`, desc: bills ? `객단가 ${won(billNet / bills)}원` : "온라인쇼핑몰 제외" },
    { label: "POS 원가 기준 이익률", value: share(costSales - costAmount, costSales), desc: "해당 월 전체 기준" },
  ];

  const dates = [...new Set(data.days.map((d) => d.date))].sort();
  const monthKeys = Array.from({ length: 12 }, (_, i) => `${data.to.slice(0, 4)}${String(i + 1).padStart(2, "0")}`);
  const hourKeys = [...new Set(inScope(data.hours).filter((h) => h.net > 0).map((h) => h.hour))].sort((a, b) => a - b);

  const merged = new Map<string, { code: string; name: string; taxed: boolean; qty: number; net: number; discount: number; vat: number; shops: Set<string> }>();
  for (const p of inScope(data.products)) {
    if (!taxOk(p.taxed)) continue;
    const key = `${p.code}|${p.taxed}`;
    const row = merged.get(key) ?? { code: p.code, name: p.name, taxed: p.taxed, qty: 0, net: 0, discount: 0, vat: 0, shops: new Set<string>() };
    row.qty += p.qty;
    row.net += p.net;
    row.discount += p.discount;
    row.vat += p.vat;
    row.shops.add(p.shop);
    merged.set(key, row);
  }
  const q = query.trim().toLowerCase();
  const products = [...merged.values()]
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.includes(q))
    .sort((a, b) => {
      const d = sort.key === "name" ? a.name.localeCompare(b.name, "ko") : a[sort.key] - b[sort.key];
      return sort.desc ? -d : d;
    });
  const nameOf = (code: string) => SHOPS.find((s) => s.code === code)?.name ?? code;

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
      <form
        className="rb-card rb-filters flex flex-wrap items-center gap-2 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          load({ from: toYmd(from), to: toYmd(to) });
        }}
      >
        <input type="date" aria-label="시작일" required value={from} min={toInput(data.minDate)} max={toInput(maxDate)} onChange={(e) => setFrom(e.target.value)} className="rounded-md border border-mist px-3 py-2" />
        ~
        <input type="date" aria-label="종료일" required value={to} min={toInput(data.minDate)} max={toInput(maxDate)} onChange={(e) => setTo(e.target.value)} className="rounded-md border border-mist px-3 py-2" />
        <button type="submit" disabled={isPending} className="rounded-md bg-brine px-5 py-2 font-bold text-white disabled:opacity-50">
          {isPending ? "조회 중…" : "조회"}
        </button>
        {presets.map((p) => (
          <button key={p.label} type="button" disabled={isPending} className="rb-chip" onClick={() => load({ from: p.from, to: p.to })}>
            {p.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted">
          보관 {toInput(data.minDate)} ~ {toInput(maxDate)}
          {data.collectedAt && ` · 수집 ${data.collectedAt}`}
        </span>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rb-chip" aria-pressed={picked.length === 0} onClick={() => setPicked([])}>
            전체
          </button>
          {available.map((s) => (
            <button
              key={s.code}
              type="button"
              className="rb-chip"
              aria-pressed={picked.includes(s.code)}
              onClick={() => setPicked((p) => (p.includes(s.code) ? p.filter((c) => c !== s.code) : [...p, s.code]))}
            >
              <i style={{ background: s.color }} />
              {s.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "taxed", "free"] as const).map((t) => (
            <button key={t} type="button" className="rb-chip" aria-pressed={tax === t} onClick={() => setTax(t)}>
              {{ all: "과세+면세", taxed: "과세만", free: "면세만" }[t]}
            </button>
          ))}
          <label className="flex items-center gap-1.5 text-sm text-muted">
            <input
              type="checkbox"
              checked={withMuseum}
              onChange={(e) => {
                setWithMuseum(e.target.checked);
                if (!e.target.checked) setPicked((p) => p.filter((c) => c !== MUSEUM));
              }}
            />
            박물관 포함
          </label>
        </div>
      </div>

      {error && <p className="text-sm font-semibold text-crimsond">{error}</p>}

      <div className="rb-kpis-wrap">
        <section className="rb-kpis" aria-label="주요 지표">
          {kpis.map((k) => (
            <div key={k.label} className={k.strong ? "on" : undefined}>
              <span>{k.label}</span>
              <b className={k.value.startsWith("-") && k.value !== "-" ? "rb-negative" : undefined}>{k.value}</b>
              <small>{k.desc}</small>
            </div>
          ))}
        </section>
      </div>

      <section className="rb-card">
        <ReportTitle title="업장별 과세·면세 매출 [단위: 원]" />
        <div className="overflow-x-auto">
          <table className="grid-table rb-dense">
            <thead>
              <tr>
                <th className="text-left">업장</th>
                <th>과세</th>
                <th>면세</th>
                <th>합계</th>
                <th className="text-left">과세·면세</th>
                <th>구성비</th>
                <th>부가세</th>
                <th>할인</th>
                <th>영수증</th>
                <th>객단가</th>
                <th>원가율</th>
              </tr>
            </thead>
            <tbody>
              {shops.map((s) => {
                const own = data.days.filter((d) => d.shop === s.code);
                const ownTaxed = total(own.filter((d) => d.taxed), (d) => d.net);
                const ownNet = total(own, (d) => d.net);
                const count = data.bills.find((b) => b.shop === s.code)?.count ?? 0;
                const cost = data.costs.find((c) => c.shop === s.code);
                return (
                  <tr key={s.code}>
                    <td className="font-sans">{s.name}</td>
                    <td className={(ownTaxed ?? 0) < 0 ? "text-crimsond" : undefined}>{won(ownTaxed)}</td>
                    <td>{won(ownNet - ownTaxed)}</td>
                    <td className={ownNet < 0 ? "font-bold text-crimsond" : "font-bold"}>{won(ownNet)}</td>
                    <td>
                      <TaxBar taxed={ownTaxed} amount={ownNet} />
                    </td>
                    <td>{share(ownNet, taxed + free)}</td>
                    <td>{won(total(own, (d) => d.vat))}</td>
                    <td>{won(total(own, (d) => d.discount))}</td>
                    <td>{s.code === MALL ? "일괄" : won(count)}</td>
                    <td>{s.code === MALL || !count ? "-" : won(ownNet / count)}</td>
                    <td>{cost ? share(cost.cost, cost.sales) : "-"}</td>
                  </tr>
                );
              })}
              <tr className="total-row">
                <td className="font-sans">합계</td>
                <td className={(taxed ?? 0) < 0 ? "text-crimsond" : undefined}>{won(taxed)}</td>
                <td className={(free ?? 0) < 0 ? "text-crimsond" : undefined}>{won(free)}</td>
                <td>{won(taxed + free)}</td>
                <td>
                  <TaxBar taxed={taxed} amount={taxed + free} />
                </td>
                <td>{taxed + free ? "100%" : "-"}</td>
                <td className={(vat ?? 0) < 0 ? "text-crimsond" : undefined}>{won(vat)}</td>
                <td>{won(total(days, (d) => d.discount))}</td>
                <td className={(bills ?? 0) < 0 ? "text-crimsond" : undefined}>{won(bills)}</td>
                <td>{bills ? won(billNet / bills) : "-"}</td>
                <td>{share(costAmount, costSales)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <TaxLegend />
      </section>

      <PayTable title="결제수단별 과세·면세 [단위: 원]" head="결제수단" rows={inScope(data.payments)} nameOf={nameOf} empty="이 기간의 결제수단 자료가 없습니다. 결제수단은 2026년 1월부터 수집돼 있습니다." />
      <PayTable title="카드사별 과세·면세 [단위: 원]" head="카드사" rows={inScope(data.cards)} nameOf={nameOf} empty="이 기간의 카드 승인이 없습니다." />

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rb-card">
          <ReportTitle title="일별 매출" />
          <StackedBars
            labels={dates.map((d) => `${+d.slice(4, 6)}/${+d.slice(6, 8)}`)}
            series={[
              { name: "과세", color: TAX_COLOR, values: dates.map((d) => total(shown.filter((r) => r.taxed && r.date === d), (r) => r.net)) },
              { name: "면세", color: FREE_COLOR, values: dates.map((d) => total(shown.filter((r) => !r.taxed && r.date === d), (r) => r.net)) },
            ]}
          />
          <TaxLegend />
        </section>
        <section className="rb-card">
          <ReportTitle title={`${data.to.slice(0, 4)}년 월별 매출`} />
          <StackedBars
            labels={monthKeys.map((m) => `${+m.slice(4)}월`)}
            series={shops.map((s) => ({
              name: s.name,
              color: s.color,
              values: monthKeys.map((m) =>
                total(
                  data.months.filter((r) => r.shop === s.code && r.month === m),
                  (r) => (tax === "all" ? r.net : tax === "free" ? r.free : r.net - r.free),
                ),
              ),
            }))}
          />
        </section>
      </div>

      <section className="rb-card">
        <ReportTitle title="시간대별 매출 [영수증 등록 시각 기준]" />
        <StackedBars
          width={1280}
          labels={hourKeys.map((h) => `${h}시`)}
          series={shops.map((s) => ({
            name: s.name,
            color: s.color,
            values: hourKeys.map((h) => total(data.hours.filter((r) => r.shop === s.code && r.hour === h), (r) => r.net)),
          }))}
        />
      </section>

      <section className="rb-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">상품별 매출</h2>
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
          <table className="grid-table min-w-[760px]">
            <colgroup>
              <col style={{ width: "36%" }} />
            </colgroup>
            <thead>
              <tr>
                <th className="text-left">{sortHead("name", "상품")}</th>
                <th>과면세</th>
                <th>{sortHead("qty", "수량")}</th>
                <th>{sortHead("net", "실매출")}</th>
                <th>구성비</th>
                <th>{sortHead("discount", "할인")}</th>
                <th>{sortHead("vat", "부가세")}</th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 && (
                <tr>
                  <td colSpan={7} className="font-sans">
                    조건에 맞는 상품이 없습니다.
                  </td>
                </tr>
              )}
              {products.slice(0, limit).map((p) => (
                <tr key={`${p.code}${p.taxed}`}>
                  <td className="font-sans">
                    {p.name}
                    <span className="block text-xs text-muted">
                      {p.code} · {[...p.shops].map(nameOf).join(", ")}
                    </span>
                  </td>
                  <td>{p.taxed ? "과세" : "면세"}</td>
                  <td className={(p.qty ?? 0) < 0 ? "text-crimsond" : undefined}>{won(p.qty)}</td>
                  <td className={p.net < 0 ? "font-bold text-crimsond" : "font-bold"}>{won(p.net)}</td>
                  <td>{share(p.net, net)}</td>
                  <td className={(p.discount ?? 0) < 0 ? "text-crimsond" : undefined}>{won(p.discount)}</td>
                  <td className={(p.vat ?? 0) < 0 ? "text-crimsond" : undefined}>{won(p.vat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {products.length > limit && (
          <button type="button" onClick={() => setLimit((l) => l + 50)} className="mx-auto mt-4 block rounded-full border border-mist px-5 py-2 text-sm font-semibold">
            더 보기 ({won(products.length - limit)}개 남음)
          </button>
        )}
        <p className="rb-note">
          OKPOS 영수증 기준이며 실매출은 총매출에서 할인을 뺀 금액입니다. 과세 금액에는 부가세가 들어 있습니다. 결제수단·카드사·시간대 표에는
          과세/면세 선택이 적용되지 않습니다.
        </p>
      </section>
    </div>
  );
}

function TaxBar({ taxed, amount }: { taxed: number; amount: number }) {
  const width = amount > 0 ? Math.min(100, Math.max(0, (taxed / amount) * 100)) : 0;
  return (
    <div
      className="flex h-3 overflow-hidden rounded bg-[#efeae1]"
      title={`과세 ${share(taxed, amount)} · 면세 ${share(amount - taxed, amount)}`}
    >
      {amount > 0 && (
        <>
          <div style={{ width: `${width}%`, background: TAX_COLOR }} />
          <div style={{ width: `${100 - width}%`, background: FREE_COLOR }} />
        </>
      )}
    </div>
  );
}

function TaxLegend() {
  return (
    <p className="mt-3 flex gap-4 text-xs text-muted">
      {[
        ["과세", TAX_COLOR],
        ["면세", FREE_COLOR],
      ].map(([name, color]) => (
        <span key={name} className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
          {name}
        </span>
      ))}
    </p>
  );
}

const PAY_KEYS = ["count", "canceled", "amount", "taxed", "vat"] as const;

function sumPay(name: string, rows: OkposPayRow[]): OkposPayRow {
  const out: OkposPayRow = { shop: "", name, count: 0, canceled: 0, amount: 0, taxed: 0, vat: 0 };
  for (const r of rows) for (const k of PAY_KEYS) out[k] += r[k];
  return out;
}

function PayTable({
  title,
  head,
  rows,
  nameOf,
  empty,
}: {
  title: string;
  head: string;
  rows: OkposPayRow[];
  nameOf: (code: string) => string;
  empty: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const groups = [...new Set(rows.map((r) => r.name))]
    .map((name) => sumPay(name, rows.filter((r) => r.name === name)))
    .sort((a, b) => b.amount - a.amount);

  const cells = (r: OkposPayRow) => (
    <>
      <td className={(r.count ?? 0) < 0 ? "text-crimsond" : undefined}>{won(r.count)}</td>
      <td className={(r.canceled ?? 0) < 0 ? "text-crimsond" : undefined}>{won(r.canceled)}</td>
      <td className={r.amount < 0 ? "font-bold text-crimsond" : "font-bold"}>{won(r.amount)}</td>
      <td className={(r.taxed ?? 0) < 0 ? "text-crimsond" : undefined}>{won(r.taxed)}</td>
      <td>{won(r.taxed - r.vat)}</td>
      <td className={(r.vat ?? 0) < 0 ? "text-crimsond" : undefined}>{won(r.vat)}</td>
      <td>{won(r.amount - r.taxed)}</td>
      <td>
        <TaxBar taxed={r.taxed} amount={r.amount} />
      </td>
      <td>{share(r.amount - r.taxed, r.amount)}</td>
    </>
  );

  return (
    <section className="rb-card">
      <ReportTitle title={title} />
      {groups.length === 0 ? (
        <p className="py-4 text-sm text-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="grid-table rb-dense">
            <thead>
              <tr>
                <th className="text-left">{head}</th>
                <th>건수</th>
                <th>취소</th>
                <th>금액</th>
                <th>과세</th>
                <th>공급가액</th>
                <th>부가세</th>
                <th>면세</th>
                <th className="text-left">과세·면세</th>
                <th>면세 비중</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.name}>
                  <tr>
                    <td className="font-sans">
                      <button type="button" aria-expanded={open === g.name} onClick={() => setOpen(open === g.name ? null : g.name)} className="text-left font-semibold">
                        {open === g.name ? "▾" : "▸"} {g.name}
                      </button>
                    </td>
                    {cells(g)}
                  </tr>
                  {open === g.name &&
                    rows
                      .filter((r) => r.name === g.name)
                      .sort((a, b) => b.amount - a.amount)
                      .map((r) => (
                        <tr key={r.shop} className="text-muted">
                          <td className="font-sans">
                            <span className="pl-4">{nameOf(r.shop)}</span>
                          </td>
                          {cells(r)}
                        </tr>
                      ))}
                </Fragment>
              ))}
              <tr className="total-row">
                <td className="font-sans">합계</td>
                {cells(sumPay("합계", rows))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function StackedBars({
  labels,
  series,
  width: W = 640,
}: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
  width?: number;
}) {
  const height = 240;
  const left = 56;
  const bottom = 26;
  const top = 10;
  if (labels.length === 0) return <p className="py-4 text-sm text-muted">이 기간에 매출이 없습니다.</p>;

  const totals = labels.map((_, i) => total(series, (s) => Math.max(0, s.values[i])));
  const max = niceMax(Math.max(...totals));
  const slot = (W - left) / labels.length;
  const every = Math.ceil(labels.length / 12);
  const y = (v: number) => height - bottom - (v / max) * (height - bottom - top);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${height}`} className={W === 1280 ? "block w-full min-w-[720px]" : "block w-full min-w-[460px]"} role="img" aria-label="누적 막대 차트">
        {[0, 0.25, 0.5, 0.75, 1].map((r) => (
          <g key={r}>
            <line x1={left} x2={W} y1={y(max * r)} y2={y(max * r)} stroke={r === 0 ? "#14283a" : "#efeae1"} />
            <text x={left - 8} y={y(max * r) + 4} fontSize={12} textAnchor="end" fill="#50616b">
              {short(max * r)}
            </text>
          </g>
        ))}
        {labels.map((label, i) => {
          const parts = series.map((s) => ({ name: s.name, color: s.color, v: Math.max(0, s.values[i]) })).filter((p) => p.v > 0);
          const tooltip = [`${label} ${won(totals[i])}원`, ...parts.map((p) => `${p.name} ${won(p.v)}원`)].join("\n");
          return (
            <g key={label}>
              <title>{tooltip}</title>
              <rect x={left + i * slot} y={top} width={slot} height={height - bottom - top} fill="transparent" />
              {parts.map((p, k) => {
                const base = total(parts.slice(0, k), (b) => b.v);
                return (
                  <rect key={p.name} x={left + i * slot + slot * 0.17} width={slot * 0.66} y={y(base + p.v)} height={y(base) - y(base + p.v)} fill={p.color} />
                );
              })}
              {i % every === 0 && (
                <text x={left + i * slot + slot / 2} y={height - 8} fontSize={12} textAnchor="middle" fill="#50616b">
                  {label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
