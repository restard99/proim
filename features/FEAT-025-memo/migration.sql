-- ============================================================
-- FEAT-025-memo: 개인 메모장
-- ============================================================
-- 새 테이블 1개. 본인 메모만 읽고 쓸 수 있다(관리자 포함 다른 사람은 볼 수 없다). 기존 자료는 바뀌지 않는다.

BEGIN;

CREATE TABLE IF NOT EXISTS memos (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL DEFAULT public.my_tenant_id() REFERENCES tenants(id),
  user_id    UUID NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  content    TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 20000), -- 서식 포함. 글자 수 2,000자 제한은 화면에서 확인
  color      TEXT NOT NULL DEFAULT 'yellow' CHECK (color IN ('yellow', 'pink', 'green', 'blue', 'purple', 'gray')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS memos_user_idx ON memos (user_id, updated_at DESC);

ALTER TABLE memos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON memos FROM anon, authenticated;
GRANT SELECT, DELETE ON memos TO authenticated;
GRANT INSERT (content, color) ON memos TO authenticated;
GRANT UPDATE (content, color) ON memos TO authenticated;

DROP TRIGGER IF EXISTS memos_touch ON memos;
CREATE TRIGGER memos_touch BEFORE UPDATE ON memos FOR EACH ROW EXECUTE FUNCTION public.board_touch_updated_at();

DROP POLICY IF EXISTS "memos_self" ON memos;
CREATE POLICY "memos_self" ON memos FOR ALL
  USING (user_id = auth.uid() AND tenant_id = public.my_tenant_id())
  WITH CHECK (user_id = auth.uid() AND tenant_id = public.my_tenant_id());

COMMIT;
