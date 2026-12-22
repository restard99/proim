import { notFound } from "next/navigation";
import { CalendarPage, type CalendarParams } from "@/components/calendar/CalendarPage";

export default async function FilteredSchedulePage({ params, searchParams }: { params: Promise<{ filter: string }>; searchParams: CalendarParams }) {
  const { filter } = await params;
  if (filter !== "mine" && filter !== "team" && filter !== "company") notFound();
  return <CalendarPage filter={filter} searchParams={searchParams} />;
}
