"use server";

import { getInventoryLedger, type InventoryCategory, type InventoryLedgerRow } from "@/lib/yerp/inventory";
import { assertMenuAccess } from "@/lib/auth/menu-access";

export type InventoryData = {
  rows: InventoryLedgerRow[];
  totalBeginAmt: number;
  totalInAmt: number;
  totalOutAmt: number;
  totalEndAmt: number;
};

export async function getInventoryData(
  category: InventoryCategory,
  period?: { start: string; end: string },
): Promise<InventoryData> {
  await assertMenuAccess("/inventory");
  return getInventoryLedger(category, period);
}
