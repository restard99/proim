-- FEAT-021 되돌리기. 비공개 글은 다시 모두에게 보이게 되므로, 비공개 글이 있으면 멈춘다. 알림은 모두 지워진다.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM board_posts WHERE is_private) THEN RAISE EXCEPTION '비공개 글이 있습니다. 먼저 삭제하거나 공개로 바꾸세요.'; END IF;
END $$;
DROP TRIGGER IF EXISTS board_posts_notify ON board_posts;
DROP TRIGGER IF EXISTS board_comments_notify ON board_comments;
DROP FUNCTION IF EXISTS public.board_notify_post();
DROP FUNCTION IF EXISTS public.board_notify_comment();
CREATE OR REPLACE FUNCTION public.mark_board_post_read(p_post_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO board_reads (post_id, user_id, tenant_id)
  SELECT p.id, auth.uid(), p.tenant_id FROM board_posts p
  WHERE p.id = p_post_id
    AND p.tenant_id = public.my_tenant_id()
    AND (p.board <> 'team' OR p.team = public.my_team() OR p.author_id = auth.uid() OR public.is_tenant_admin(p.tenant_id))
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    UPDATE board_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  END IF;
END $$;
DROP TABLE IF EXISTS notifications;
DROP POLICY IF EXISTS "board_posts_select" ON board_posts;
CREATE POLICY "board_posts_select" ON board_posts FOR SELECT USING (
  tenant_id = public.my_tenant_id()
  AND (board <> 'team' OR team = public.my_team() OR author_id = auth.uid() OR public.is_tenant_admin(tenant_id))
);
ALTER TABLE board_posts DROP COLUMN IF EXISTS is_private, DROP COLUMN IF EXISTS notify;
COMMIT;
