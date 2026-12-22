"use server";

import { createClient } from "@/lib/supabase/server";

export async function markAllNotificationsRead(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  return !error;
}
