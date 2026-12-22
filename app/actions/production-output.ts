"use server";

import { hasMenuAccess } from "@/lib/auth/menu-access";
import { getProductionByCategory, type ProductionByCategoryResult } from "@/lib/yerp/production-output";

export async function getProductionByCategoryData(params: {
  startDate: string;
  endDate: string;
}): Promise<ProductionByCategoryResult> {
  // 생산일지 화면의 공정별 생산량 집계 — 그 화면을 볼 수 있는 사람만 Y-ERP를 조회한다.
  if (!(await hasMenuAccess("/production-logs"))) return { byCategory: [], unweightedItems: [] };

  return getProductionByCategory(params);
}
