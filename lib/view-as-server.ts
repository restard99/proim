import "server-only";
import { cookies } from "next/headers";
import { VIEW_AS_COOKIE } from "./view-as";

// 관리자가 다른 직원으로 보는 중인지. 이때는 그 직원의 개인 일정과 메모를 감춘다.
export async function isViewingAs(): Promise<boolean> {
  return (await cookies()).has(VIEW_AS_COOKIE);
}
