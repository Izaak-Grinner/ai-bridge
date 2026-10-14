// クリップボード・共有・画像の保存

/** data URL → Blob (同期。共有はクリック直後に呼ぶ必要があるので await しない) */
export function dataUrlToBlob(url: string): Blob {
  const [head = '', body = ''] = url.split(',');
  const type = head.match(/data:([^;,]+)/)?.[1] ?? 'application/octet-stream';
  const bytes = head.includes(';base64')
    ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(body));
  return new Blob([bytes], { type });
}

export type ImageSource = string | Blob;

export const toBlob = (img: ImageSource): Blob => (typeof img === 'string' ? dataUrlToBlob(img) : img);

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

/**
 * 画像 (PNG) をクリップボードに入れる。
 * Safari はクリック直後に ClipboardItem を作る必要があるので、中身は Promise のまま渡す
 */
export async function copyImage(image: ImageSource | Promise<ImageSource>): Promise<void> {
  const png = Promise.resolve(image).then(toBlob);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** 画像をファイルとして保存する (クリップボードに入れられないブラウザ用) */
export function downloadImage(image: ImageSource, filename: string): void {
  const a = document.createElement('a');
  a.href = typeof image === 'string' ? image : URL.createObjectURL(image);
  a.download = filename;
  a.click();
  if (typeof image !== 'string') setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** スマホなどで、共有メニューから AI のアプリに渡せるか */
export function canShare(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.share
    && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
}
