"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseSeomdeulchaeSalesRawWorkbook } from "@/lib/executive/parse-seomdeulchae-sales-raw";
import { canUploadSeomdeulchaeSales } from "@/components/layout/nav-items";
import { getGrantedHrefs } from "@/lib/auth/menu-access";

const MAX_SIZE = 15 * 1024 * 1024;
// Supabase/PostgREST 요청 하나에 너무 많은 행을 한 번에 보내면 타임아웃/실패 위험이 있어
// 나눠서 올린다. 같은 (날짜,업장,상품코드)는 upsert라 겹치는 기간을 다시 올려도 안전하다.
const CHUNK_SIZE = 500;

export type UploadSalesRawResult =
  | { ok: true; recordCount: number; dateRange: { start: string; end: string } }
  | { ok: false; message: string; errors?: string[] };

export type SalesRawSummary = {
  rowCount: number;
  minDate: string | null;
  maxDate: string | null;
  lastUploadedAt: string | null;
};

async function getSelf(supabase: Awaited<ReturnType<typeof createClient>>) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase.from("profiles").select("tenant_id, team, role").eq("id", user.id).single();
  if (!profile) return null;

  return {
    userId: user.id,
    tenantId: profile.tenant_id as string,
    team: profile.team as string,
    role: profile.role as string,
  };
}

export async function uploadSeomdeulchaeSalesRaw(formData: FormData): Promise<UploadSalesRawResult> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "파일을 선택하세요." };
  if (file.size > MAX_SIZE) return { ok: false, message: "파일 크기는 15MB 이하만 가능합니다." };
  if (!/\.xlsx?$/i.test(file.name)) return { ok: false, message: "엑셀(.xls/.xlsx) 파일만 업로드할 수 있습니다." };

  const supabase = await createClient();
  const self = await getSelf(supabase);
  if (!self) return { ok: false, message: "로그인이 필요합니다." };

  const grantedHrefs = await getGrantedHrefs(supabase, self.userId);
  if (!canUploadSeomdeulchaeSales(self.team, self.role) && !grantedHrefs.has("/executive/sales-upload")) {
    return { ok: false, message: "업로드 권한이 없습니다." };
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  let parsed;
  try {
    parsed = parseSeomdeulchaeSalesRawWorkbook(buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : "엑셀 파일을 읽는 중 오류가 발생했습니다.";
    return { ok: false, message };
  }
  if (!parsed.ok) return { ok: false, message: `업로드 실패 (${parsed.errors.length}건 오류)`, errors: parsed.errors };

  const rows = parsed.rows.map((r) => ({
    tenant_id: self.tenantId,
    sale_date: r.saleDate,
    corp_code: r.corpCode,
    business_unit: r.businessUnit,
    product_code: r.productCode,
    product_name: r.productName,
    qty: r.qty,
    gross_amount: r.grossAmount,
    discount_amount: r.discountAmount,
    net_amount: r.netAmount,
    uploaded_by: self.userId,
    file_name: file.name,
  }));

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from("executive_seomdeulchae_sales_raw")
      .upsert(chunk, { onConflict: "tenant_id,sale_date,business_unit,product_code" });
    if (error) {
      return { ok: false, message: `저장 중 오류가 발생했습니다 (${i + 1}~${i + chunk.length}행 처리 중).` };
    }
  }

  const dates = parsed.rows.map((r) => r.saleDate).sort();

  revalidatePath("/admin/executive-targets");
  revalidatePath("/executive/sales-upload");
  revalidatePath("/executive/report");
  return { ok: true, recordCount: rows.length, dateRange: { start: dates[0], end: dates[dates.length - 1] } };
}

export async function getSeomdeulchaeSalesRawSummary(): Promise<SalesRawSummary> {
  const supabase = await createClient();
  const self = await getSelf(supabase);
  const empty: SalesRawSummary = { rowCount: 0, minDate: null, maxDate: null, lastUploadedAt: null };
  if (!self) return empty;

  const grantedHrefs = await getGrantedHrefs(supabase, self.userId);
  if (!canUploadSeomdeulchaeSales(self.team, self.role) && !grantedHrefs.has("/executive/sales-upload")) return empty;

  const { count } = await supabase
    .from("executive_seomdeulchae_sales_raw")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", self.tenantId);

  if (!count) return empty;

  const [{ data: minRow }, { data: maxRow }, { data: lastRow }] = await Promise.all([
    supabase
      .from("executive_seomdeulchae_sales_raw")
      .select("sale_date")
      .eq("tenant_id", self.tenantId)
      .order("sale_date", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("executive_seomdeulchae_sales_raw")
      .select("sale_date")
      .eq("tenant_id", self.tenantId)
      .order("sale_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("executive_seomdeulchae_sales_raw")
      .select("created_at")
      .eq("tenant_id", self.tenantId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    rowCount: count,
    minDate: minRow?.sale_date ?? null,
    maxDate: maxRow?.sale_date ?? null,
    lastUploadedAt: lastRow?.created_at ?? null,
  };
}

// ── 매출현황(현황판) ─────────────────────────────────────────────
// 업로드된 POS 원시 데이터를 월 단위로 집계해 보여준다. Supabase는 한 번에 최대 1000행만
// 돌려주는데 한 달치가 2천 행을 넘으므로, 반드시 나눠서 끝까지 읽어야 합계가 맞는다.
const PAGE_SIZE = 1000;

export type SalesDashboardProduct = {
  unit: string;
  code: string;
  name: string;
  qty: number;
  gross: number;
  discount: number;
  net: number;
};

export type SalesDashboardMonth = {
  yearMonth: string;
  daysInMonth: number;
  products: SalesDashboardProduct[];
  daily: Record<string, number[]>; // 업장 -> 일자별(1일이 0번) 실매출
};

export type SalesDashboardTrend = { year: string; monthly: Record<string, number[]> }; // 업장 -> 1~12월 실매출

async function requireDashboardAccess() {
  const supabase = await createClient();
  const self = await getSelf(supabase);
  if (!self) throw new Error("로그인이 필요합니다.");
  const grantedHrefs = await getGrantedHrefs(supabase, self.userId);
  if (!canUploadSeomdeulchaeSales(self.team, self.role) && !grantedHrefs.has("/executive/sales-upload")) {
    throw new Error("권한이 없습니다.");
  }
  return { supabase, tenantId: self.tenantId };
}

async function fetchAllSalesRows<T>(
  { supabase, tenantId }: Awaited<ReturnType<typeof requireDashboardAccess>>,
  columns: string,
  startDate: string,
  endDate: string,
): Promise<T[]> {
  const readPage = (from: number, withCount: boolean) =>
    supabase
      .from("executive_seomdeulchae_sales_raw")
      .select(columns, withCount ? { count: "exact" } : undefined)
      .eq("tenant_id", tenantId)
      .gte("sale_date", startDate)
      .lte("sale_date", endDate)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

  const first = await readPage(0, true);
  if (first.error) throw new Error("매출 데이터를 불러오지 못했습니다.");
  const total = first.count ?? 0;
  const starts: number[] = [];
  for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) starts.push(from);
  const rest = await Promise.all(starts.map((from) => readPage(from, false)));

  const rows = [...(first.data ?? [])];
  for (const page of rest) {
    if (page.error) throw new Error("매출 데이터를 불러오지 못했습니다.");
    rows.push(...(page.data ?? []));
  }
  if (rows.length !== total) throw new Error("매출 데이터를 일부만 읽었습니다. 다시 시도해주세요.");
  return rows as T[];
}

export async function getSalesDashboardMonth(yearMonth: string): Promise<SalesDashboardMonth> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(yearMonth)) throw new Error("조회월 형식이 올바르지 않습니다.");
  const access = await requireDashboardAccess();
  const [y, m] = yearMonth.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const rows = await fetchAllSalesRows<{
    sale_date: string;
    business_unit: string;
    product_code: string;
    product_name: string | null;
    qty: number | null;
    gross_amount: number | null;
    discount_amount: number | null;
    net_amount: number;
  }>(
    access,
    "sale_date, business_unit, product_code, product_name, qty, gross_amount, discount_amount, net_amount",
    `${yearMonth}-01`,
    `${yearMonth}-${String(daysInMonth).padStart(2, "0")}`,
  );

  const products = new Map<string, SalesDashboardProduct>();
  const daily: Record<string, number[]> = {};
  for (const r of rows) {
    const net = Number(r.net_amount);
    daily[r.business_unit] ??= Array<number>(daysInMonth).fill(0);
    daily[r.business_unit][Number(r.sale_date.slice(8, 10)) - 1] += net;

    const key = `${r.business_unit}|${r.product_code}`;
    let p = products.get(key);
    if (!p) {
      p = {
        unit: r.business_unit,
        code: r.product_code,
        name: r.product_name ?? r.product_code,
        qty: 0,
        gross: 0,
        discount: 0,
        net: 0,
      };
      products.set(key, p);
    }
    p.qty += Number(r.qty ?? 0);
    p.gross += Number(r.gross_amount ?? 0);
    p.discount += Number(r.discount_amount ?? 0);
    p.net += net;
  }

  return { yearMonth, daysInMonth, products: [...products.values()], daily };
}

export async function getSalesDashboardTrend(year: string): Promise<SalesDashboardTrend> {
  if (!/^\d{4}$/.test(year)) throw new Error("연도 형식이 올바르지 않습니다.");
  const access = await requireDashboardAccess();
  const rows = await fetchAllSalesRows<{ sale_date: string; business_unit: string; net_amount: number }>(
    access,
    "sale_date, business_unit, net_amount",
    `${year}-01-01`,
    `${year}-12-31`,
  );
  const monthly: Record<string, number[]> = {};
  for (const r of rows) {
    monthly[r.business_unit] ??= Array<number>(12).fill(0);
    monthly[r.business_unit][Number(r.sale_date.slice(5, 7)) - 1] += Number(r.net_amount);
  }
  return { year, monthly };
}
