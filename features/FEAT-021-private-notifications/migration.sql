-- ============================================================
-- FEAT-021-private-notifications: 비공개 글 / 그룹웨어 종 알림
-- ============================================================
-- 게시글 테이블에 항목 2개, 알림 테이블 1개를 추가하고 게시글 조회 규칙에 비공개 조건을 더한다.
-- 기존 글은 모두 공개로 유지된다. 전체가 하나의 트랜잭션이다.

BEGIN;

ALTER TABLE board_posts ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE board_posts ADD COLUMN IF NOT EXISTS notify     BOOLEAN NOT NULL DEFAULT TRUE; -- 등록할 때 알림을 보낼지
GRANT INSERT (is_private, notify) ON board_posts TO authenticated;
GRANT UPDATE (is_private) ON board_posts TO authenticated;

-- 비공개 글은 작성자와 관리자만 읽는다. 댓글, 첨부, 본문 사진은 글의 조회 규칙을 따르므로 함께 가려진다.
DROP POLICY IF EXISTS "board_posts_select" ON board_posts;
CREATE POLICY "board_posts_select" ON board_posts FOR SELECT USING (
  tenant_id = public.my_tenant_id()
  AND (
    author_id = auth.uid()
    OR public.is_tenant_admin(tenant_id)
    OR (NOT is_private AND (board <> 'team' OR team = public.my_team()))
  )
);

CREATE TABLE IF NOT EXISTS notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('post', 'comment')),
  post_id    UUID NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_post_idx ON notifications (post_id);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notifications FROM anon, authenticated;
GRANT SELECT ON notifications TO authenticated;
GRANT UPDATE (read_at) ON notifications TO authenticated;

DROP POLICY IF EXISTS "notifications_self_select" ON notifications;
CREATE POLICY "notifications_self_select" ON notifications FOR SELECT USING (
  user_id = auth.uid() AND tenant_id = public.my_tenant_id()
);
DROP POLICY IF EXISTS "notifications_self_update" ON notifications;
CREATE POLICY "notifications_self_update" ON notifications FOR UPDATE USING (
  user_id = auth.uid() AND tenant_id = public.my_tenant_id()
) WITH CHECK (user_id = auth.uid());

-- 새 글: 읽을 수 있는 직원에게 알린다(작성자 제외, 비공개 글 제외). 글 제목은 저장하지 않고 볼 때마다 글에서 읽는다.
CREATE OR REPLACE FUNCTION public.board_notify_post()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM notifications WHERE tenant_id = NEW.tenant_id AND created_at < NOW() - INTERVAL '90 days';
  IF NEW.notify AND NOT NEW.is_private THEN
    INSERT INTO notifications (tenant_id, user_id, kind, post_id, actor_name)
    SELECT NEW.tenant_id, p.id, 'post', NEW.id, NEW.author_name
    FROM profiles p
    WHERE p.tenant_id = NEW.tenant_id AND p.status = 'approved' AND p.id <> NEW.author_id
      AND (NEW.board <> 'team' OR p.team = NEW.team);
  END IF;
  RETURN NULL;
END $$;

-- 새 댓글: 글 작성자와 그 글에 댓글을 단 사람에게 알린다(본인 제외). 비공개 글이면 작성자와 관리자에게만.
CREATE OR REPLACE FUNCTION public.board_notify_comment()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO notifications (tenant_id, user_id, kind, post_id, actor_name)
  SELECT DISTINCT NEW.tenant_id, p.id, 'comment', NEW.post_id, NEW.author_name
  FROM board_posts b
  JOIN profiles p ON p.tenant_id = b.tenant_id AND p.status = 'approved'
  WHERE b.id = NEW.post_id
    AND p.id <> NEW.author_id
    AND (p.id = b.author_id OR EXISTS (SELECT 1 FROM board_comments c WHERE c.post_id = b.id AND c.author_id = p.id))
    AND (NOT b.is_private OR p.id = b.author_id OR p.role = 'admin');
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.board_notify_post() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.board_notify_comment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS board_posts_notify ON board_posts;
CREATE TRIGGER board_posts_notify AFTER INSERT ON board_posts FOR EACH ROW EXECUTE FUNCTION public.board_notify_post();
DROP TRIGGER IF EXISTS board_comments_notify ON board_comments;
CREATE TRIGGER board_comments_notify AFTER INSERT ON board_comments FOR EACH ROW EXECUTE FUNCTION public.board_notify_comment();

-- 글을 열면 조회수를 올리고, 그 글의 내 알림을 읽음으로 바꾼다. 비공개 조건을 반영한다.
CREATE OR REPLACE FUNCTION public.mark_board_post_read(p_post_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO board_reads (post_id, user_id, tenant_id)
  SELECT p.id, auth.uid(), p.tenant_id FROM board_posts p
  WHERE p.id = p_post_id
    AND p.tenant_id = public.my_tenant_id()
    AND (
      p.author_id = auth.uid()
      OR public.is_tenant_admin(p.tenant_id)
      OR (NOT p.is_private AND (p.board <> 'team' OR p.team = public.my_team()))
    )
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    UPDATE board_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  END IF;
  UPDATE notifications SET read_at = NOW() WHERE post_id = p_post_id AND user_id = auth.uid() AND read_at IS NULL;
END $$;

COMMIT;
