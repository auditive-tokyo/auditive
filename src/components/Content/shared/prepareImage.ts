/** 長いほうの辺をこの大きさまで縮める。 */
const MAX_EDGE = 2000;
const QUALITY = 0.85;
/** サーバー（content_crud）の上限と同じ。 */
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/** 画像として受け付けるファイルか。SVG はスクリプトを仕込めるので受け付けない。 */
export const isUploadableImage = (file: File): boolean =>
  file.type.startsWith("image/") && file.type !== "image/svg+xml";

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, type, QUALITY);
  });

/**
 * アップロードする前に、ブラウザの中で画像を縮めて WebP にする。
 * 描き直すので、写真に入っている EXIF（撮った場所の GPS など）も消える。
 * GIF はアニメーションが消えないように、そのまま返す。
 */
export const prepareImage = async (file: File): Promise<Blob> => {
  if (file.type === "image/gif") {
    if (file.size > IMAGE_MAX_BYTES) throw new Error("The GIF is larger than 10 MB.");
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    // 縦に撮った写真の向きは EXIF の通りに直す
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser can't read this image format.");
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process the image.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob = await toBlob(canvas, "image/webp");
  // WebP に書き出せないブラウザ（古い Safari など）は PNG を返してくる。
  // 透過がありうる PNG は PNG のまま、それ以外は JPEG にする
  if (blob?.type !== "image/webp") {
    blob = await toBlob(canvas, file.type === "image/png" ? "image/png" : "image/jpeg");
  }
  if (!blob) throw new Error("Could not process the image.");
  if (blob.size > IMAGE_MAX_BYTES) throw new Error("The image is larger than 10 MB.");
  return blob;
};

/** markdown の画像の代替テキスト。ファイル名から作る（貼り付けた画像の "image" は使わない）。 */
export const altFromFileName = (name: string): string => {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/[[\]\\]/g, "").trim();
  return base === "image" ? "" : base;
};
