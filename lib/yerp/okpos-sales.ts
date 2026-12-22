import "server-only";
import { yerpQuery } from "./client";

// 섬들채 OKPOS 매출. Y-ERP와 같은 SQL Server의 OKPOS_DB에 사내 수집 프로그램이 매일 자정
// 무렵 전날분까지 저장한다. 앱은 같은 읽기 전용 계정으로 조회만 한다.
// 날짜는 모두 'YYYYMMDD' 문자열이다.

export type OkposSales = {
  from: string;
  to: string;
  minDate: string;
  maxDate: string;
  collectedAt: string | null;
  days: { date: string; shop: string; taxed: boolean; net: number; vat: number; discount: number }[];
  bills: { shop: string; count: number }[];
  products: {
    shop: string;
    code: string;
    name: string;
    taxed: boolean;
    qty: number;
    net: number;
    discount: number;
    vat: number;
  }[];
  payments: OkposPayRow[];
  cards: OkposPayRow[];
  hours: { shop: string; hour: number; net: number }[];
  costs: { shop: string; sales: number; cost: number }[]; // 원가 분석은 월 단위라 기간에 걸친 달 전체 기준
  months: { month: string; shop: string; net: number; free: number }[]; // to가 속한 해의 월별
};

export type OkposPayRow = {
  shop: string;
  name: string;
  count: number;
  canceled: number;
  amount: number;
  taxed: number;
  vat: number;
};

type Row = Record<string, string | number | null>;
const num = (v: string | number | null) => Number(v ?? 0);
const str = (v: string | number | null) => String(v ?? "");

export async function getOkposRange(): Promise<{ minDate: string; maxDate: string; collectedAt: string | null }> {
  const rows = await yerpQuery<Row>(
    `SELECT MIN(SALE_DATE) AS A, MAX(SALE_DATE) AS B, CONVERT(varchar(16), MAX(COLLECTED_AT), 120) AS C
     FROM OKPOS_DB.dbo.S_DAY_TAX`,
  );
  return { minDate: str(rows[0]?.A), maxDate: str(rows[0]?.B), collectedAt: (rows[0]?.C as string | null) ?? null };
}

const toPayRow = (r: Row): OkposPayRow => ({
  shop: str(r.SHOP),
  name: str(r.NAME),
  count: num(r.CNT),
  canceled: num(r.CANCELED),
  amount: num(r.AMT),
  taxed: num(r.TAXED),
  vat: num(r.VAT),
});

export async function getOkposSales(from: string, to: string): Promise<OkposSales> {
  const range = { from, to };
  const [info, days, bills, products, payments, cards, hours, costs, months] = await Promise.all([
    getOkposRange(),
    yerpQuery<Row>(
      `SELECT SALE_DATE, SHOP_CD, TAX_TYPE, SUM(DCM_SALE_AMT) AS NET, SUM(VAT_AMT) AS VAT, SUM(DC_AMT) AS DC
       FROM OKPOS_DB.dbo.V_SALES_SHOP_TAX_DAY
       WHERE SALE_DATE BETWEEN @from AND @to
       GROUP BY SALE_DATE, SHOP_CD, TAX_TYPE`,
      range,
    ),
    // 한 영수증에 과세·면세 상품이 섞일 수 있어 과면세별 건수를 더하지 않고 영수증을 직접 센다.
    yerpQuery<Row>(
      `SELECT SHOP, COUNT(*) AS CNT
       FROM (SELECT DISTINCT Q_DATE, Q_SHOP_CD AS SHOP, POS_NO, BILL_NO
             FROM OKPOS_DB.dbo.S_BILL_LINE WHERE Q_DATE BETWEEN @from AND @to) b
       GROUP BY SHOP`,
      range,
    ),
    yerpQuery<Row>(
      `SELECT SHOP_CD, PROD_CD, MAX(PROD_NM) AS PROD_NM, TAX_TYPE, SUM(SALE_QTY) AS QTY,
         SUM(DCM_SALE_AMT) AS NET, SUM(DC_AMT) AS DC, SUM(VAT_AMT) AS VAT
       FROM OKPOS_DB.dbo.V_SALES_LINE
       WHERE SALE_DATE BETWEEN @from AND @to
       GROUP BY SHOP_CD, PROD_CD, TAX_TYPE`,
      range,
    ),
    // 결제수단별 과세·면세: 그 영수증의 실제 과세·부가세 비율로 결제금액을 나눈다.
    // 한 수단으로 낸 영수증(대부분)은 실제 값 그대로다.
    yerpQuery<Row>(
      `SELECT p.Q_SHOP_CD AS SHOP, m.NAME,
         SUM(CASE WHEN p.SALE_YN = 'N' THEN 0 ELSE 1 END) AS CNT,
         SUM(CASE WHEN p.SALE_YN = 'N' THEN 1 ELSE 0 END) AS CANCELED,
         SUM(m.AMT) AS AMT,
         SUM(m.AMT * l.TAXED / NULLIF(l.NET, 0)) AS TAXED,
         SUM(m.AMT * l.VAT / NULLIF(l.NET, 0)) AS VAT
       FROM OKPOS_DB.dbo.S_BILL_PAY p
       LEFT JOIN (
         SELECT SALE_DATE, SHOP_CD, POS_NO, BILL_NO, SUM(DCM_SALE_AMT) AS NET, SUM(VAT_AMT) AS VAT,
           SUM(CASE WHEN TAX_TYPE = N'과세' THEN DCM_SALE_AMT ELSE 0 END) AS TAXED
         FROM OKPOS_DB.dbo.V_SALES_LINE
         WHERE SALE_DATE BETWEEN @from AND @to
         GROUP BY SALE_DATE, SHOP_CD, POS_NO, BILL_NO
       ) l ON l.SALE_DATE = p.Q_DATE AND l.SHOP_CD = p.Q_SHOP_CD AND l.POS_NO = p.POS_NO AND l.BILL_NO = p.BILL_NO
       CROSS APPLY (VALUES
         (N'신용카드', ISNULL(p.CRD_CARD_AMT, 0)),
         (N'단순현금', ISNULL(p.CASH_AMT2, 0)),
         (N'현금영수증', ISNULL(p.CASH_BILL_AMT, 0)),
         (N'외상', ISNULL(p.WES_AMT, 0)),
         (N'기타', ISNULL(p.TOT_PAY_AMT, 0) - ISNULL(p.CRD_CARD_AMT, 0) - ISNULL(p.CASH_AMT2, 0)
                   - ISNULL(p.CASH_BILL_AMT, 0) - ISNULL(p.WES_AMT, 0))
       ) m(NAME, AMT)
       WHERE p.Q_DATE BETWEEN @from AND @to AND m.AMT <> 0
       GROUP BY p.Q_SHOP_CD, m.NAME`,
      range,
    ),
    yerpQuery<Row>(
      `SELECT SHOP_CD AS SHOP, CRDCP_NM AS NAME,
         SUM(CASE WHEN SALE_YN = 'N' THEN 0 ELSE 1 END) AS CNT,
         SUM(CASE WHEN SALE_YN = 'N' THEN 1 ELSE 0 END) AS CANCELED,
         SUM(APPR_REQ_AMT) AS AMT, SUM(TAX_AMT) AS TAXED, SUM(VAT_AMT) AS VAT
       FROM OKPOS_DB.dbo.V_CARD_TAX
       WHERE SALE_DATE BETWEEN @from AND @to
       GROUP BY SHOP_CD, CRDCP_NM`,
      range,
    ),
    yerpQuery<Row>(
      `SELECT Q_SHOP_CD AS SHOP, LEFT(POS_INS_DT, 2) AS HH, SUM(DCM_SALE_AMT) AS NET
       FROM OKPOS_DB.dbo.S_BILL_LINE
       WHERE Q_DATE BETWEEN @from AND @to
       GROUP BY Q_SHOP_CD, LEFT(POS_INS_DT, 2)`,
      range,
    ),
    yerpQuery<Row>(
      `SELECT SHOP_CD AS SHOP, SUM(SALE_TOT) AS SALES, SUM(COST_AMT) AS COST
       FROM OKPOS_DB.dbo.P_SHOP_PROFIT
       WHERE Q_MONTH BETWEEN @fromMonth AND @toMonth
       GROUP BY SHOP_CD`,
      { fromMonth: from.slice(0, 6), toMonth: to.slice(0, 6) },
    ),
    yerpQuery<Row>(
      `SELECT LEFT(SALE_DATE, 6) AS YM, SHOP_CD AS SHOP, SUM(DCM_SALE_AMT) AS NET, SUM(NO_VAT_SALE_AMT) AS FREE
       FROM OKPOS_DB.dbo.S_DAY_TAX
       WHERE SALE_DATE BETWEEN @yearStart AND @yearEnd
       GROUP BY LEFT(SALE_DATE, 6), SHOP_CD`,
      { yearStart: `${to.slice(0, 4)}0101`, yearEnd: `${to.slice(0, 4)}1231` },
    ),
  ]);

  return {
    from,
    to,
    ...info,
    days: days.map((r) => ({
      date: str(r.SALE_DATE),
      shop: str(r.SHOP_CD),
      taxed: r.TAX_TYPE === "과세",
      net: num(r.NET),
      vat: num(r.VAT),
      discount: num(r.DC),
    })),
    bills: bills.map((r) => ({ shop: str(r.SHOP), count: num(r.CNT) })),
    products: products.map((r) => ({
      shop: str(r.SHOP_CD),
      code: str(r.PROD_CD),
      name: str(r.PROD_NM) || str(r.PROD_CD),
      taxed: r.TAX_TYPE === "과세",
      qty: num(r.QTY),
      net: num(r.NET),
      discount: num(r.DC),
      vat: num(r.VAT),
    })),
    payments: payments.map(toPayRow),
    cards: cards.map(toPayRow),
    hours: hours.map((r) => ({ shop: str(r.SHOP), hour: num(r.HH), net: num(r.NET) })),
    costs: costs.map((r) => ({ shop: str(r.SHOP), sales: num(r.SALES), cost: num(r.COST) })),
    months: months.map((r) => ({ month: str(r.YM), shop: str(r.SHOP), net: num(r.NET), free: num(r.FREE) })),
  };
}

// 주간업무보고 6페이지(섬들채 매출)가 쓰는 집계. 매출현황판과 같은 자료·같은 기준(실매출액)이다.
// 업장 이름은 매출 목표(executive_seomdeulchae_unit_target)에 쓰는 이름에 맞춘다.
export const OKPOS_MUSEUM_UNIT = "박물관";
const UNIT_BY_SHOP: Record<string, string> = {
  B38129: "소금가게",
  B38367: "택배/쇼핑몰",
  B38361: "소금아이스크림",
  B38365: "해양힐링센터",
  B38362: "카라반",
  B38363: "소금항카페",
  B38366: OKPOS_MUSEUM_UNIT,
};
const MUSEUM_SHOP = "B38366"; // 별도 법인이라 상품 순위에서 뺀다

export async function getOkposNetByUnit(from: string, to: string): Promise<Map<string, number>> {
  const rows = await yerpQuery<Row>(
    `SELECT SHOP_CD, SUM(DCM_SALE_AMT) AS NET
     FROM OKPOS_DB.dbo.S_DAY_TAX
     WHERE SALE_DATE BETWEEN @from AND @to
     GROUP BY SHOP_CD`,
    { from, to },
  );
  return new Map(rows.flatMap((r) => (UNIT_BY_SHOP[str(r.SHOP_CD)] ? [[UNIT_BY_SHOP[str(r.SHOP_CD)], num(r.NET)] as const] : [])));
}

export type OkposProductTotal = { productCode: string; productName: string; qty: number; amount: number };

export async function getOkposProductTotals(from: string, to: string): Promise<Map<string, OkposProductTotal>> {
  const rows = await yerpQuery<Row>(
    `SELECT PROD_CD, MAX(PROD_NM) AS PROD_NM, SUM(SALE_QTY) AS QTY, SUM(DCM_SALE_AMT) AS NET
     FROM OKPOS_DB.dbo.V_SALES_LINE
     WHERE SALE_DATE BETWEEN @from AND @to AND SHOP_CD <> @museum
     GROUP BY PROD_CD`,
    { from, to, museum: MUSEUM_SHOP },
  );
  return new Map(
    rows.map((r) => {
      const code = str(r.PROD_CD);
      return [code, { productCode: code, productName: str(r.PROD_NM) || code, qty: num(r.QTY), amount: num(r.NET) }];
    }),
  );
}
