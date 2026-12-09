import { AppError } from '../shared/errors';

const IMAGE_EXTENSION = /\.(?:jpe?g|png|webp|bmp|avif)$/i;
/** Resolve a filename under root/Goods ID; keep existing GoodsID/path references compatible. */
export function validateLocalPath(value: string, goodsId: string): string[] {
  if (!/^\d{1,30}$/.test(goodsId)) throw new AppError('GOODS_ID_INVALID', 'Goods ID must be digits stored as plain text.');
  const path = value.trim();
  if (!path) return [];
  if (/^[\\/]|^[A-Za-z]:|^[a-z][a-z0-9+.-]*:/i.test(path) || /[\u0000-\u001f]/.test(path)) {
    throw new AppError('IMAGE_PATH_INVALID', 'For LOCAL, use one image filename per line. The Goods ID folder is added automatically.', 'Example: 01-main.png');
  }
  const parts = path.replace(/\\/g, '/').split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) {
    throw new AppError('IMAGE_PATH_INVALID', 'Image filenames and legacy paths cannot contain empty, "." or ".." segments.');
  }
  if (parts.length === 1) parts.unshift(goodsId);
  else if (parts[0] !== goodsId) throw new AppError('IMAGE_FOLDER_MISMATCH', 'A legacy image path must start with this row’s Goods ID. You can enter just the filename instead.', path);
  if (!IMAGE_EXTENSION.test(parts[parts.length - 1]!)) throw new AppError('IMAGE_FORMAT_UNSUPPORTED', 'Use JPG, JPEG, PNG, WEBP, BMP or AVIF images.', path);
  return parts;
}

function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host === 'localhost' || /\.(?:localhost|local|internal|lan|home|test|invalid)$/.test(host)) return false;
  // Do not resolve arbitrary local network names or permit literal IP endpoints.
  if (!host.includes('.') || host.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(host)) return false;
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host);
}

export function validateImageUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new AppError('IMAGE_URL_INVALID', 'An image URL is invalid. Use a direct HTTPS image link.'); }
  if (url.protocol !== 'https:' || url.username || url.password || !isPublicHostname(url.hostname) || (url.port && url.port !== '443')) {
    throw new AppError('IMAGE_URL_INVALID', 'Image URLs must use HTTPS on a public hostname, without credentials or a custom port.');
  }
  return url;
}

export function imageOriginPattern(value: string): string { return `${validateImageUrl(value).origin}/*`; }


/**
 * Temu product-card thumbnails may use a kwcdn imageView2 transformation to
 * request a resized AVIF while the source file is a full-size PNG/JPEG.
 * Drop ONLY the known, unsigned transformation on the known image host and an
 * explicit raster-image pathname. Never strip arbitrary URL query strings:
 * other hosts and even other kwcdn URLs may require signed parameters.
 */
export function normalizeTemuProductImageUrl(value: string): string {
  const url = validateImageUrl(value);
  const isTemuImageHost = url.hostname.toLowerCase() === 'img.kwcdn.com';
  const hasRasterPath = /\.(?:png|jpe?g|webp|bmp)$/i.test(url.pathname);
  const isImageViewTransformation = /^\?imageView2(?:\/|$)/i.test(url.search);
  if (isTemuImageHost && hasRasterPath && isImageViewTransformation) {
    url.search = '';
  }
  url.hash = '';
  return url.href;
}
