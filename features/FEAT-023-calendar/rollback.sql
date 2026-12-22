-- FEAT-023 되돌리기. 등록된 일정이 있으면 함께 사라지므로 멈춘다.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM calendar_events) THEN RAISE EXCEPTION '등록된 일정이 있습니다. 먼저 백업하고 비운 뒤 다시 실행하세요.'; END IF;
END $$;
DELETE FROM notifications WHERE post_id IS NULL;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_target_check;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('post', 'comment'));
ALTER TABLE notifications DROP COLUMN IF EXISTS event_id;
ALTER TABLE notifications ALTER COLUMN post_id SET NOT NULL;
DROP TABLE IF EXISTS calendar_attendees, calendar_events;
DROP FUNCTION IF EXISTS public.calendar_fill_event();
DROP FUNCTION IF EXISTS public.calendar_fill_attendee();
DROP FUNCTION IF EXISTS public.calendar_notify_attendee();
DROP FUNCTION IF EXISTS public.calendar_notify_change();
DROP FUNCTION IF EXISTS public.calendar_is_attendee(UUID);
COMMIT;
