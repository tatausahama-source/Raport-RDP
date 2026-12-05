let memoryAuthToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorizedHandler = fn;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function resolveAssetUrl(
  url?: string | null,
  fallback = './src/assets/images/logo_assalaam_1796444498704.jpg'
): string {
  const target = (url || '').trim() || fallback;
  if (target.startsWith('/src/assets/')) {
    return `.${target}`;
  }
  return target;
}

export async function apiRequest<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  const targetUrl = url.startsWith('/api/') && API_BASE ? `${API_BASE}${url}` : url;
  const res = await fetch(targetUrl, { ...options, headers });
  if (res.status === 401 && memoryAuthToken && onUnauthorizedHandler) {
    onUnauthorizedHandler();
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Permintaan gagal (${res.status})`);
    }
    return data as T;
  }

  if (!res.ok) {
    throw new Error(`Permintaan gagal (${res.status})`);
  }
  return (await res.text()) as unknown as T;
}

export function fileToSafeImageDataUrl(file: File, maxBytes = 1_500_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Format gambar harus PNG, JPG, atau WEBP.'));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error('Ukuran gambar maksimal 1.5 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}
