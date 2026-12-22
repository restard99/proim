// 휴대폰 사진(수 MB)을 본문용으로 줄인다. 움직이는 GIF와 이미 작은 사진은 그대로 둔다.
const MAX_SIDE = 1800;
const SMALL = 700 * 1024;

export async function shrinkImage(file: File): Promise<File> {
  if (file.type === "image/gif" || file.size <= SMALL) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    // 투명한 PNG가 검게 변하지 않도록 PNG·WebP는 WebP로, 사진(JPEG)은 JPEG로 저장한다.
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
    if (!blob || blob.type !== type || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + (type === "image/jpeg" ? ".jpg" : ".webp"), { type });
  } catch {
    return file;
  }
}
