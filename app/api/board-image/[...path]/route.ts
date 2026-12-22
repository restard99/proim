import { createClient } from "@/lib/supabase/server";
import { IMAGE_PATH } from "@/lib/board/images";

// 본문 이미지를 보여준다. 저장소 조회 정책이 판정하므로, 볼 수 없는 글의 사진은 주소를 알아도 열리지 않는다.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!IMAGE_PATH.test(path)) return new Response(null, { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.storage.from("board-attachments").createSignedUrl(path, 300);
  if (!data) return new Response(null, { status: 404 });
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, "Cache-Control": "private, max-age=240" } });
}
