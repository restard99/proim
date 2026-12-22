import { MonthCalendar } from "@/components/layout/MonthCalendar";
import { getMyWorklogMarks } from "@/lib/home/worklog-marks";
import { kstToday } from "@/lib/kst";

export default async function SchedulePage() {
  const today = kstToday();
  return (
    <div className="gw-page">
      <h1 className="gw-page-title">월간 달력</h1>
      <p className="mt-1.5 text-sm text-muted">업무일지를 쓴 날이 표시됩니다. 일정 등록 기능은 준비 중입니다.</p>
      <div className="mt-6">
        <MonthCalendar today={today} marks={await getMyWorklogMarks()} large />
      </div>
    </div>
  );
}
