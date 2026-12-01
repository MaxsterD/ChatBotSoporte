import type { BusinessHoursStatus, ChatDetail, ChatSummary, Message, Session } from './types';

export const CALLS_ONLY_MODE =
  String((import.meta as any).env?.VITE_CALLS_ONLY ?? 'false').toLowerCase() === 'true';

const SESSION_KEY = 'sismacliente.session.v1';
const SAVED_CREDENTIALS_KEY = 'sismacliente.credentials.v1';

export interface SavedClientCredentials {
  name?: string;
  email: string;
  phone?: string;
  password: string;
}

export function getSavedCredentials(): SavedClientCredentials | null {
  try {
    const raw = localStorage.getItem(SAVED_CREDENTIALS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveClientCredentials(creds: SavedClientCredentials | null) {
  try {
    if (creds) {
      localStorage.setItem(SAVED_CREDENTIALS_KEY, JSON.stringify(creds));
    } else {
      localStorage.removeItem(SAVED_CREDENTIALS_KEY);
    }
  } catch {}
}

export function getStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {}
}

// Resuelve la URL de la API: si está en desarrollo usa http://localhost:4000 o soporte.factorres.com
export function resolveApiUrl(): string {
  const envUrl = (import.meta as any).env?.VITE_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, '');
  // Si estamos en un subdominio diferente o puerto local en dev
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return 'http://localhost:4000';
  }
  // En producción se usa la ruta raíz del dominio actual o soporte.factorres.com
  return window.location.origin;
}

export const API_URL = resolveApiUrl();

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: (() => void) | null = null;
let refreshing: Promise<boolean> | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function performRefresh(): Promise<boolean> {
  const session = getStoredSession();
  if (!session?.refreshToken) return false;

  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    if (!response.ok) return false;
    const data = (await response.json()) as {
      accessToken: string;
      refreshToken: string;
      user: Session['user'];
    };
    saveSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
    });
    return true;
  } catch {
    return false;
  }
}

export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = performRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
};

async function request<T>(path: string, options: RequestOptions = {}, retry = true): Promise<T> {
  const session = getStoredSession();
  const headers: Record<string, string> = {};
  if (session) headers.authorization = `Bearer ${session.accessToken}`;
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor de soporte.');
  }

  if (response.status === 401) {
    if (retry && session?.refreshToken) {
      const renewed = await refreshSession();
      if (renewed) return request<T>(path, options, false);
    }
    saveSession(null);
    unauthorizedHandler?.();
    throw new ApiError(401, 'Tu sesión expiró. Vuelve a iniciar sesión.', 'unauthorized');
  }

  const text = await response.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }

  if (!response.ok) {
    const error = data?.error;
    throw new ApiError(
      response.status,
      error?.message ?? data?.message ?? 'No se pudo completar la solicitud',
      error?.code ?? 'error',
    );
  }

  return data as T;
}

export const api = {
  login(email: string, password: string) {
    return request<Session>('/auth/login', { method: 'POST', body: { email, password } }, false);
  },
  register(name: string, email: string, phone: string, password: string) {
    return request<Session>(
      '/auth/register',
      { method: 'POST', body: { name, email, phone, password } },
      false,
    );
  },
  logout(refreshToken: string) {
    return request<void>('/auth/logout', { method: 'POST', body: { refreshToken } }, false);
  },
  me() {
    return request<{ user: Session['user'] }>('/auth/me', {}, true);
  },
  listChats() {
    return request<{ chats: ChatSummary[] }>('/chats', {}, true);
  },
  createChat(title?: string) {
    return request<ChatDetail>('/chats', { method: 'POST', body: { title } }, true);
  },
  getChat(chatId: string) {
    return request<ChatDetail>(`/chats/${chatId}`, {}, true);
  },
  uploadImage(base64: string, filename?: string, mimeType?: string) {
    return request<{ url: string; filename: string }>(
      '/upload',
      { method: 'POST', body: { base64, filename, mimeType } },
      true,
    );
  },
  sendMessage(chatId: string, content: string, imageUrl?: string | null) {
    return request<{ message: Message }>(
      `/chats/${chatId}/messages`,
      { method: 'POST', body: { content, imageUrl } },
      true,
    );
  },
  requestHuman(chatId: string) {
    return request<{ chat: ChatSummary }>(
      `/chats/${chatId}/request-human`,
      { method: 'POST' },
      true,
    );
  },
  closeChat(chatId: string) {
    return request<{ ok: boolean }>(`/chats/${chatId}/close`, { method: 'POST' }, true);
  },
  getBusinessHours() {
    return request<{ status: BusinessHoursStatus }>('/business-hours', {}, false);
  },
  getTelephonyStatus() {
    return request<any>('/api/telephony/status', {}, false);
  },
};
