import { IMAGES_PER_ITEM, MAX_IMAGE_BYTES, MIN_IMAGE_EDGE } from '../shared/config';
import { AppError } from '../shared/errors';
import type { ImagePayload, InputItem } from '../shared/types';
import { readLocalImage } from './local';
import { imageOriginPattern, normalizeTemuProductImageUrl, validateImageUrl } from './paths';

const IMAGE_TIMEOUT_MS = 25_000;
export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/bmp' | 'image/avif';
export function detectImageMime(bytes: Uint8Array): SupportedImageMime {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value)) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
  if (bytes.length >= 16 && ascii(4, 8) === 'ftyp') {
    const boxLength = Math.min(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0), bytes.length, 256);
    if (['avif', 'avis'].includes(ascii(8, 12))) return 'image/avif';
    for (let offset = 16; offset + 4 <= boxLength; offset += 4) if (['avif', 'avis'].includes(ascii(offset, offset + 4))) return 'image/avif';
  }
  throw new AppError('IMAGE_FORMAT_UNSUPPORTED', 'The file is not a supported image. Use JPG, PNG, WEBP, BMP or AVIF.', 'HTML pages and SVG files cannot be used as carousel images.');
}

export function validateImageDimensions(width: number, height: number): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) throw new AppError('IMAGE_DECODE_FAILED', 'The image does not have readable dimensions.');
  if (width !== height) throw new AppError('IMAGE_ASPECT_RATIO', 'The Main image must have a 1:1 aspect ratio.', `Actual size: ${width} × ${height}px. Prepare a square image.`);
  if (width < MIN_IMAGE_EDGE || height < MIN_IMAGE_EDGE) throw new AppError('IMAGE_TOO_SMALL', `The Main image must be at least ${MIN_IMAGE_EDGE} × ${MIN_IMAGE_EDGE}px.`, `Actual size: ${width} × ${height}px.`);
  if (width * height > 64_000_000) throw new AppError('IMAGE_DIMENSIONS_TOO_LARGE', 'The image exceeds the 64-megapixel processing limit. Resize it before uploading.');
}

export function requiredImageOrigins(items: InputItem[]): string[] {
  return [...new Set(items.filter(item => item.imageSource === 'URL').flatMap(item => item.images.slice(0, IMAGES_PER_ITEM).map(imageOriginPattern)))];
}

function safeReference(url: URL): string { return `${url.origin}${url.pathname}`; }
async function checkOrigin(url: URL): Promise<void> {
  const origin = `${url.origin}/*`;
  if (!(await chrome.permissions.contains({ origins: [origin] }))) {
    throw new AppError('IMAGE_HOST_PERMISSION', `Read access is required for ${url.hostname}.`, 'Grant access to the image host in the panel, then retry this item.');
  }
}

async function boundedBytes(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_IMAGE_BYTES) throw new AppError('IMAGE_TOO_LARGE', 'The Main image exceeds the 5 MB limit.');
  if (!response.body) throw new AppError('IMAGE_EMPTY', 'The image response was empty.');
  const reader = response.body.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) { await reader.cancel(); throw new AppError('IMAGE_TOO_LARGE', 'The Main image exceeds the 5 MB limit.'); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  if (!size) throw new AppError('IMAGE_EMPTY', 'The image response was empty.');
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

async function downloadImage(value: string, goodsId: string): Promise<File> {
  // Normalize at download time too: this covers products saved by previous
  // extension versions before the database stored canonical URLs.
  let current = validateImageUrl(normalizeTemuProductImageUrl(value));
  await checkOrigin(current);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);
  try {
    for (let redirects = 0; redirects <= 3; redirects++) {
      const response = await fetch(current.href, { credentials: 'omit', cache: 'no-store', redirect: 'manual', signal: controller.signal, referrerPolicy: 'no-referrer' });
      // Fetch can hide Location on an opaque redirect. Never follow an uninspectable destination.
      if (response.type === 'opaqueredirect') throw new AppError('IMAGE_DIRECT_URL_REQUIRED', 'This image link redirects to another location. Use the final direct HTTPS image URL.', safeReference(current));
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || redirects === 3) throw new AppError('IMAGE_DIRECT_URL_REQUIRED', 'The image link has too many redirects or no readable destination. Use a direct image URL.');
        current = validateImageUrl(new URL(location, current).href);
        await checkOrigin(current);
        continue;
      }
      if (!response.ok) throw new AppError('IMAGE_HTTP_ERROR', `The image host returned HTTP ${response.status}.`, safeReference(current));
      if (response.url) {
        current = validateImageUrl(response.url);
        await checkOrigin(current);
      }
      const mime = (response.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase();
      if (mime === 'text/html' || mime === 'application/xhtml+xml' || mime === 'image/svg+xml') throw new AppError('IMAGE_URL_NOT_IMAGE', 'The URL returned a web page or SVG instead of a supported raster image.', safeReference(current));
      const bytes = await boundedBytes(response);
      const actualMime = detectImageMime(bytes);
      let fileName = `${goodsId}-01-main`;
      try { fileName = decodeURIComponent(current.pathname.split('/').pop() || fileName); } catch { /* Use a safe fallback if percent encoding is malformed. */ }
      return new File([bytes.buffer as ArrayBuffer], fileName, { type: actualMime });
    }
    throw new AppError('IMAGE_DIRECT_URL_REQUIRED', 'Use a direct HTTPS image URL.');
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (controller.signal.aborted) throw new AppError('IMAGE_TIMEOUT', 'Downloading the Main image timed out.', safeReference(current));
    throw new AppError('IMAGE_DOWNLOAD_FAILED', 'Could not download the Main image.', `Check host access and the direct image URL on ${current.hostname}.`);
  } finally { clearTimeout(timeout); }
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 32_768) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32_768)));
  return btoa(chunks.join(''));
}

function uploadName(name: string, goodsId: string, mime: SupportedImageMime): string {
  const extensions: Record<SupportedImageMime, string> = { 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/bmp':'bmp','image/avif':'avif' };
  const stem = name.replace(/\.[^.]*$/, '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_').slice(0, 120) || `${goodsId}-01-main`;
  return `${stem}.${extensions[mime]}`;
}

export async function prepareMainImage(item: InputItem): Promise<ImagePayload> {
  let file: File;
  if (item.imageSource === 'LOCAL') file = await readLocalImage(item.images[0] || '', item.goodsId);
  else if (item.imageSource === 'URL' && item.images[0]) file = await downloadImage(item.images[0], item.goodsId);
  else throw new AppError('IMAGE_SOURCE_INVALID', 'This item does not have a valid image source and reference.');
  if (!file.size) throw new AppError('IMAGE_EMPTY', 'The Main image file is empty.');
  if (file.size > MAX_IMAGE_BYTES) throw new AppError('IMAGE_TOO_LARGE', 'The Main image exceeds the 5 MB limit.');
  const buffer = await file.arrayBuffer(), bytes = new Uint8Array(buffer), mime = detectImageMime(bytes);
  if (typeof createImageBitmap !== 'function') throw new AppError('IMAGE_DECODER_UNAVAILABLE', 'The browser cannot decode the Main image in the extension worker. Use a current desktop Chrome version.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(new Blob([buffer], { type: mime })); }
  catch { throw new AppError('IMAGE_DECODE_FAILED', 'The Main image could not be decoded. Re-export it as a valid PNG or JPG.'); }
  const width = bitmap.width, height = bitmap.height;
  bitmap.close();
  validateImageDimensions(width, height);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return {
    name: uploadName(file.name, item.goodsId, mime), mime, base64: bytesToBase64(bytes), size: file.size, width, height,
    sha256: [...digest].map(value => value.toString(16).padStart(2, '0')).join('')
  };
}
