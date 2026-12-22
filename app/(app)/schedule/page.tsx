import { CalendarPage, type CalendarParams } from "@/components/calendar/CalendarPage";

export default function SchedulePage({ searchParams }: { searchParams: CalendarParams }) {
  return <CalendarPage filter="all" searchParams={searchParams} />;
}
