-- ============================================================
-- FEAT-023-calendar: 캘린더 일정 / 참석자 / 일정 알림
-- ============================================================
-- 새 테이블 2개(일정, 참석자)를 만들고, 알림 테이블이 일정도 가리킬 수 있게 항목 1개를 더한다.
-- 기존 게시글, 알림 자료는 바뀌지 않는다. 전체가 하나의 트랜잭션이다.

BEGIN;

-- 날짜와 시각은 한국 시각 그대로 저장한다(시간대 변환 없음). 시각이 비어 있으면 종일 일정이다.
CREATE TABLE IF NOT EXISTS calendar_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id),
  scope        TEXT NOT NULL CHECK (scope IN ('personal', 'team', 'company')),
  team         TEXT, -- 부서 일정일 때만: 일정이 속한 부서
  author_id    UUID REFERENCES profiles(id) ON DELETE SET NULL,
  author_name  TEXT NOT NULL,
  title        TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  place        TEXT NOT NULL DEFAULT '' CHECK (char_length(place) <= 200),
  content      TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 5000),
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  start_time   TIME,
  end_time     TIME,
  repeat       TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  repeat_until DATE,
  last_date    DATE GENERATED ALWAYS AS (CASE WHEN repeat = 'none' THEN end_date ELSE repeat_until + (end_date - start_date) END) STORED,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ,
  CHECK ((scope = 'team') = (team IS NOT NULL)),
  CHECK (start_date >= DATE '2000-01-01' AND end_date BETWEEN start_date AND start_date + 366),
  CHECK ((start_time IS NULL) = (end_time IS NULL)),
  CHECK (start_time IS NULL OR end_date > start_date OR end_time >= start_time),
  CHECK ((repeat = 'none') = (repeat_until IS NULL)),
  CHECK (repeat_until IS NULL OR repeat_until BETWEEN start_date AND start_date + 1830), -- 약 5년
  -- 반복 간격보다 긴 일정은 자기 자신과 겹치므로 막는다
  CHECK (end_date - start_date < CASE repeat WHEN 'daily' THEN 1 WHEN 'weekly' THEN 7 WHEN 'monthly' THEN 28 ELSE 367 END)
);
CREATE INDEX IF NOT EXISTS calendar_events_range_idx ON calendar_events (tenant_id, start_date, last_date);

CREATE TABLE IF NOT EXISTS calendar_attendees (
  event_id   UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  user_name  TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS calendar_attendees_user_idx ON calendar_attendees (user_id);

ALTER TABLE calendar_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_attendees ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON calendar_events, calendar_attendees FROM anon, authenticated;
GRANT SELECT, DELETE ON calendar_events, calendar_attendees TO authenticated;
GRANT INSERT (scope, title, place, content, start_date, end_date, start_time, end_time, repeat, repeat_until) ON calendar_events TO authenticated;
GRANT UPDATE (scope, title, place, content, start_date, end_date, start_time, end_time, repeat, repeat_until) ON calendar_events TO authenticated;
GRANT INSERT (event_id, user_id) ON calendar_attendees TO authenticated;

-- 작성자, 회사, 부서는 로그인한 계정에서 채운다.
CREATE OR REPLACE FUNCTION public.calendar_fill_event()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE p profiles%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := NOW();
    IF NEW.scope = OLD.scope THEN RETURN NEW; END IF;
  END IF;
  SELECT * INTO p FROM profiles WHERE id = auth.uid() AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION '승인된 계정만 작성할 수 있습니다.' USING ERRCODE = '42501'; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.tenant_id := p.tenant_id;
    NEW.author_id := p.id;
    NEW.author_name := COALESCE(p.full_name, '이름 없음');
  END IF;
  NEW.team := CASE WHEN NEW.scope = 'team' THEN p.team END;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.calendar_fill_attendee()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  SELECT p.tenant_id, COALESCE(p.full_name, '이름 없음') INTO NEW.tenant_id, NEW.user_name
  FROM profiles p JOIN calendar_events e ON e.tenant_id = p.tenant_id
  WHERE p.id = NEW.user_id AND p.status = 'approved' AND e.id = NEW.event_id;
  IF NOT FOUND THEN RAISE EXCEPTION '참석자로 넣을 수 없는 계정입니다.' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;

-- 일정 규칙과 참석자 규칙이 서로를 끝없이 부르지 않도록, 참석 여부는 이 함수로만 확인한다.
CREATE OR REPLACE FUNCTION public.calendar_is_attendee(p_event_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM calendar_attendees WHERE event_id = p_event_id AND user_id = auth.uid()); $$;

REVOKE ALL ON FUNCTION public.calendar_fill_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.calendar_fill_attendee() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.calendar_is_attendee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calendar_is_attendee(UUID) TO authenticated;

DROP TRIGGER IF EXISTS calendar_events_fill ON calendar_events;
CREATE TRIGGER calendar_events_fill BEFORE INSERT OR UPDATE ON calendar_events FOR EACH ROW EXECUTE FUNCTION public.calendar_fill_event();
DROP TRIGGER IF EXISTS calendar_attendees_fill ON calendar_attendees;
CREATE TRIGGER calendar_attendees_fill BEFORE INSERT ON calendar_attendees FOR EACH ROW EXECUTE FUNCTION public.calendar_fill_attendee();

-- 개인 일정은 작성자와 참석자만 본다(관리자도 볼 수 없다). 부서 일정은 같은 부서와 관리자, 전사 일정은 모두 본다.
DROP POLICY IF EXISTS "calendar_events_select" ON calendar_events;
CREATE POLICY "calendar_events_select" ON calendar_events FOR SELECT USING (
  tenant_id = public.my_tenant_id()
  AND (
    author_id = auth.uid()
    OR scope = 'company'
    OR (scope = 'team' AND (team = public.my_team() OR public.is_tenant_admin(tenant_id)))
    OR public.calendar_is_attendee(id)
  )
);
DROP POLICY IF EXISTS "calendar_events_insert" ON calendar_events;
CREATE POLICY "calendar_events_insert" ON calendar_events FOR INSERT WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND (scope <> 'company' OR public.my_role() IN ('admin', 'ceo', 'leader'))
);
DROP POLICY IF EXISTS "calendar_events_update" ON calendar_events;
CREATE POLICY "calendar_events_update" ON calendar_events FOR UPDATE USING (
  tenant_id = public.my_tenant_id() AND author_id = auth.uid()
) WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND (scope <> 'company' OR public.my_role() IN ('admin', 'ceo', 'leader'))
);
DROP POLICY IF EXISTS "calendar_events_delete" ON calendar_events;
CREATE POLICY "calendar_events_delete" ON calendar_events FOR DELETE USING (
  tenant_id = public.my_tenant_id()
  AND (author_id = auth.uid() OR (scope <> 'personal' AND public.is_tenant_admin(tenant_id)))
);

DROP POLICY IF EXISTS "calendar_attendees_select" ON calendar_attendees;
CREATE POLICY "calendar_attendees_select" ON calendar_attendees FOR SELECT USING (
  EXISTS (SELECT 1 FROM calendar_events e WHERE e.id = event_id)
);
DROP POLICY IF EXISTS "calendar_attendees_insert" ON calendar_attendees;
CREATE POLICY "calendar_attendees_insert" ON calendar_attendees FOR INSERT WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND EXISTS (SELECT 1 FROM calendar_events e WHERE e.id = event_id AND e.author_id = auth.uid())
);
-- 작성자가 빼거나, 참석자 본인이 빠질 수 있다.
DROP POLICY IF EXISTS "calendar_attendees_delete" ON calendar_attendees;
CREATE POLICY "calendar_attendees_delete" ON calendar_attendees FOR DELETE USING (
  tenant_id = public.my_tenant_id()
  AND (user_id = auth.uid() OR EXISTS (SELECT 1 FROM calendar_events e WHERE e.id = event_id AND e.author_id = auth.uid()))
);

-- 알림: 글 또는 일정 중 하나를 가리킨다.
ALTER TABLE notifications ALTER COLUMN post_id DROP NOT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES calendar_events(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS notifications_event_idx ON notifications (event_id);
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('post', 'comment', 'event', 'event_change'));
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_target_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_target_check CHECK (
  CASE WHEN kind IN ('post', 'comment') THEN post_id IS NOT NULL AND event_id IS NULL ELSE event_id IS NOT NULL AND post_id IS NULL END
);

-- 참석자로 들어가면 알린다. 날짜, 시각, 장소가 바뀌면 참석자에게 다시 알린다.
CREATE OR REPLACE FUNCTION public.calendar_notify_attendee()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO notifications (tenant_id, user_id, kind, event_id, actor_name)
  SELECT NEW.tenant_id, NEW.user_id, 'event', e.id, e.author_name
  FROM calendar_events e WHERE e.id = NEW.event_id AND e.author_id IS DISTINCT FROM NEW.user_id;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.calendar_notify_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM notifications WHERE event_id = NEW.id AND kind = 'event_change' AND read_at IS NULL;
  INSERT INTO notifications (tenant_id, user_id, kind, event_id, actor_name)
  SELECT NEW.tenant_id, a.user_id, 'event_change', NEW.id, NEW.author_name
  FROM calendar_attendees a WHERE a.event_id = NEW.id AND a.user_id IS DISTINCT FROM NEW.author_id;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.calendar_notify_attendee() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.calendar_notify_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS calendar_attendees_notify ON calendar_attendees;
CREATE TRIGGER calendar_attendees_notify AFTER INSERT ON calendar_attendees FOR EACH ROW EXECUTE FUNCTION public.calendar_notify_attendee();
DROP TRIGGER IF EXISTS calendar_events_notify ON calendar_events;
CREATE TRIGGER calendar_events_notify AFTER UPDATE ON calendar_events FOR EACH ROW
  WHEN ((OLD.start_date, OLD.end_date, OLD.start_time, OLD.end_time, OLD.place, OLD.repeat, OLD.repeat_until)
    IS DISTINCT FROM (NEW.start_date, NEW.end_date, NEW.start_time, NEW.end_time, NEW.place, NEW.repeat, NEW.repeat_until))
  EXECUTE FUNCTION public.calendar_notify_change();

COMMIT;
