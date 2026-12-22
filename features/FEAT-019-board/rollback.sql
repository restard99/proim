-- FEAT-019 되돌리기. 주의: 게시글, 댓글, 첨부 목록이 모두 지워진다. 파일 보관함의 파일은 따로 지워야 한다.
BEGIN;
DROP POLICY IF EXISTS "board_attachments_file_insert" ON storage.objects;
DROP POLICY IF EXISTS "board_attachments_file_select" ON storage.objects;
DROP POLICY IF EXISTS "board_attachments_file_delete" ON storage.objects;
DROP FUNCTION IF EXISTS public.mark_board_post_read(UUID);
DROP TABLE IF EXISTS board_reads, board_attachments, board_comments, board_posts;
DROP FUNCTION IF EXISTS public.board_fill_author();
DROP FUNCTION IF EXISTS public.board_touch_updated_at();
DROP FUNCTION IF EXISTS public.my_team();
DROP FUNCTION IF EXISTS public.my_role();
COMMIT;
