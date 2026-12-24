import "server-only";
import { yerpQuery } from "./client";
import type { YerpCorpCode } from "./corps";

// Y-ERP 전표(AC_GNR_SLIP_T)는 법인마다 도입 연도(2026년)부터만 있어서, 전표만 더하면 전년도에서
// 넘어온 채권·채무가 통째로 빠진다. 전년도 이월 잔액은 거래처별 이월 테이블(AC_CUST_INIT_CROV_T)에
// 따로 들어 있고, 전표와 같은 거래처코드를 쓴다. PRDNO_DT는 "연도 + 0000"(예: 20260000),
// AMT는 계정의 정상 방향이 양수다(채권·채무 모두 잔액이 있으면 +).
export type OpeningBalance = { name: string; amount: number };

export type OpeningBalances = {
  // 이 날짜 이후의 전표만 이월 잔액에 더해야 한다. 이월이 매년 새로 생성되면 그 이전 전표는
  // 이미 이월 잔액에 들어 있어 중복 합산되기 때문이다.
  slipsFrom: string;
  byCustomer: Map<string, OpeningBalance>;
};

// accountCodes: 4자리 계정코드(예: 0108)
export async function getOpeningBalances(params: {
  corpCode: YerpCorpCode;
  accountCodes: string[];
  startDate: string;
  endDate: string;
  customerCode?: string;
  search?: string;
}): Promise<OpeningBalances> {
  const accountClause = `LEFT(i.ACC_SBJ_CD, 4) IN (${params.accountCodes.map((_, n) => `@openAcc${n}`).join(", ")})`;
  const accountInputs = Object.fromEntries(params.accountCodes.map((code, n) => [`openAcc${n}`, code]));

  // 조회 시작 연도 이하의 가장 최근 이월을 쓴다(새해 이월이 아직 안 됐으면 전년도 이월 + 전년도 전표).
  // 시작일이 첫 이월보다 앞서면 기간 안에 있는 첫 이월을 써서 기말잔액이 맞게 한다.
  const [base] = await yerpQuery<{ BASE: string | null }>(
    `
    SELECT COALESCE(
      MAX(CASE WHEN LEFT(i.PRDNO_DT, 4) <= @startYear THEN LEFT(i.PRDNO_DT, 4) END),
      MIN(CASE WHEN LEFT(i.PRDNO_DT, 4) <= @endYear THEN LEFT(i.PRDNO_DT, 4) END)
    ) AS BASE
    FROM SHUSER.AC_CUST_INIT_CROV_T i
    WHERE i.CORP_CODE = @corpCode AND ${accountClause}
    `,
    {
      corpCode: params.corpCode,
      startYear: params.startDate.slice(0, 4),
      endYear: params.endDate.slice(0, 4),
      ...accountInputs,
    },
  );
  const baseYear = base?.BASE;
  if (!baseYear) return { slipsFrom: "00000000", byCustomer: new Map() };

  const rows = await yerpQuery<{ CUST_CD: string; CUST_NM: string | null; AMT: number | null }>(
    `
    SELECT i.CUST_CD, MAX(c.CUST_NM) AS CUST_NM, SUM(i.AMT) AS AMT
    FROM SHUSER.AC_CUST_INIT_CROV_T i
    LEFT JOIN SHUSER.SH_CUST_T c
      ON c.MEMB_BUSNPERS_NO = i.MEMB_BUSNPERS_NO AND c.CORP_CODE = i.CORP_CODE AND c.CUST_CD = i.CUST_CD
    WHERE i.CORP_CODE = @corpCode AND ${accountClause}
      AND LEFT(i.PRDNO_DT, 4) = @baseYear
      ${params.customerCode ? "AND i.CUST_CD = @openCust" : ""}
      ${params.search ? customerSearchClause("i") : ""}
    GROUP BY i.CUST_CD
    `,
    {
      corpCode: params.corpCode,
      baseYear,
      ...accountInputs,
      ...(params.customerCode ? { openCust: params.customerCode } : {}),
      ...(params.search ? { search: `%${params.search}%` } : {}),
    },
  );

  return {
    slipsFrom: `${baseYear}0101`,
    byCustomer: new Map(
      rows.map((r) => [r.CUST_CD, { name: r.CUST_NM ?? r.CUST_CD, amount: Number(r.AMT ?? 0) }]),
    ),
  };
}

// 거래처명 검색은 거래처코드 단위로 건다. 전표마다 적힌 거래처명이 다른 경우가 있어 전표를 이름으로
// 직접 거르면, 이월 잔액은 전부 들어오고 전표는 일부만 들어와 검색했을 때만 잔액이 달라진다.
export function customerSearchClause(alias: string) {
  return `AND ${alias}.CUST_CD IN (
    SELECT s.CUST_CD FROM SHUSER.AC_GNR_SLIP_T s WHERE s.CORP_CODE = @corpCode AND s.CUST_NM LIKE @search
    UNION
    SELECT m.CUST_CD FROM SHUSER.SH_CUST_T m WHERE m.CORP_CODE = @corpCode AND m.CUST_NM LIKE @search
  )`;
}
