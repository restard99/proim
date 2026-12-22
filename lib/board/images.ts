// 본문 이미지 주소: /api/board-image/<올린 사람 id>/<파일>. 열 때마다 글을 볼 권한이 있는지 확인한다.
export const IMAGE_ROUTE = "/api/board-image/";
export const INLINE_IMAGE_NAME = "본문 이미지";
const PATH = "[0-9a-f-]{36}/[0-9a-f-]{36}\\.(?:jpg|jpeg|png|webp|gif)";
export const IMAGE_PATH = new RegExp(`^${PATH}$`);

export const inlineImagePaths = (html: string): string[] => [
  ...new Set([...html.matchAll(new RegExp(`${IMAGE_ROUTE}(${PATH})`, "g"))].map((m) => m[1])),
];
