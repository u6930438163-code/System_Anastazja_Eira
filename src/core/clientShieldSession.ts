// Ephemeral in-memory operator session holder for Shadow Anti-Eavesdrop Shield.
// Intentionally kept strictly in JavaScript memory (never written to localStorage/sessionStorage).

export interface ShieldSessionState {
  sessionId: string;
  token: string;
  keyEpoch: number;
  expiresAtMs: number;
}

let activeSession: ShieldSessionState | null = null;
let inflightSessionPromise: Promise<ShieldSessionState | null> | null = null;
let inflightRestorePromise: Promise<ShieldSessionState | null> | null = null;
let lastAuthEventAtMs = 0;

export function notifyAuthenticationRequired(): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastAuthEventAtMs < 1500) return;
  lastAuthEventAtMs = now;
  window.dispatchEvent(new Event('shadow:authentication-required'));
}

export function getOperatorShieldSession(): ShieldSessionState | null {
  if (activeSession && activeSession.expiresAtMs <= Date.now()) {
    activeSession = null;
  }
  return activeSession;
}

export function setOperatorShieldSession(next: ShieldSessionState | null): void {
  activeSession = next;
}

export type ShieldAuthMode = 'loopback' | 'claim_required' | 'token_required';
export type ShieldIngressMode = 'loopback' | 'aistudio_preview' | 'custom_preview' | 'double_vpn';

export interface ShieldAuthModeInfo {
  ok: boolean;
  mode: ShieldAuthMode;
  minLength: number;
  ingressMode?: ShieldIngressMode;
  remoteAuthRequired?: boolean;
  vpnReady?: boolean;
  adminTokenConfigured?: boolean;
  persistedPasscodeInvalid?: boolean;
  networkError?: boolean;
  status?: number;
}

export async function fetchShieldAuthMode(signal?: AbortSignal): Promise<ShieldAuthModeInfo> {
  try {
    const combinedSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(8000)])
      : AbortSignal.timeout(8000);
    const res = await fetch('/api/security/shield/auth-mode', {
      cache: 'no-store',
      signal: combinedSignal,
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: 'token_required',
        minLength: 12,
        networkError: res.status >= 500 || res.status === 0,
        status: res.status,
      };
    }
    const data = await res.json();
    const mode: ShieldAuthMode =
      data?.mode === 'loopback' || data?.mode === 'claim_required'
        ? data.mode
        : 'token_required';
    const ingressMode: ShieldIngressMode | undefined =
      data?.ingressMode === 'double_vpn' ||
      data?.ingressMode === 'aistudio_preview' ||
      data?.ingressMode === 'custom_preview' ||
      data?.ingressMode === 'loopback'
        ? data.ingressMode
        : undefined;
    return {
      ok: true,
      mode,
      minLength: Number(data?.minLength) || 12,
      ingressMode,
      remoteAuthRequired: Boolean(data?.remoteAuthRequired),
      vpnReady: data?.vpnReady !== false,
      adminTokenConfigured: Boolean(data?.adminTokenConfigured),
      persistedPasscodeInvalid: Boolean(data?.persistedPasscodeInvalid),
      status: res.status,
    };
  } catch {
    return {
      ok: false,
      mode: 'token_required',
      minLength: 12,
      networkError: true,
    };
  }
}

export async function restoreOperatorShieldSession(): Promise<ShieldSessionState | null> {
  const existing = getOperatorShieldSession();
  if (existing) return existing;
  if (inflightRestorePromise) return inflightRestorePromise;

  inflightRestorePromise = (async (): Promise<ShieldSessionState | null> => {
    try {
      const res = await fetch('/api/security/shield/restore', {
        headers: { 'X-Shadow-Restore': '1' },
        redirect: 'error',
        cache: 'no-store',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data?.ok && typeof data.token === 'string' && typeof data.sessionId === 'string') {
        const next: ShieldSessionState = {
          sessionId: data.sessionId,
          token: data.token,
          keyEpoch: Number(data.keyEpoch) || 1,
          expiresAtMs: Number(data.expiresAtMs) || Date.now() + 3_600_000,
        };
        activeSession = next;
        return next;
      }
      return null;
    } catch {
      return null;
    }
  })().finally(() => {
    inflightRestorePromise = null;
  });

  return inflightRestorePromise;
}

export async function claimOperatorAdminPasscode(
  passcode: string,
  label = 'Mateusz Mitek'
): Promise<{ ok: true; session: ShieldSessionState } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/security/shield/claim', {
      redirect: 'error',
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode, label }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok || typeof data.token !== 'string' || typeof data.sessionId !== 'string') {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : 'Nie udało się zapisać hasła operatora.',
      };
    }
    const next: ShieldSessionState = {
      sessionId: data.sessionId,
      token: data.token,
      keyEpoch: Number(data.keyEpoch) || 1,
      expiresAtMs: Number(data.expiresAtMs) || Date.now() + 3_600_000,
    };
    activeSession = next;
    return { ok: true, session: next };
  } catch {
    return { ok: false, error: 'Błąd połączenia podczas konfiguracji hasła operatora.' };
  }
}

export async function ensureOperatorShieldSession(
  label = 'Mateusz Mitek',
  adminToken?: string
): Promise<ShieldSessionState | null> {
  const current = getOperatorShieldSession();
  if (current) return current;
  if (inflightSessionPromise) return inflightSessionPromise;

  inflightSessionPromise = (async (): Promise<ShieldSessionState | null> => {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const unicode = Boolean(adminToken && /[^\x20-\x7e]/.test(adminToken));
        const res = await fetch('/api/security/shield/session', {
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            ...(adminToken && !unicode ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify(unicode ? { label, passcode: adminToken } : { label }),
        });
        if (res.status === 401) {
          notifyAuthenticationRequired();
          return null;
        }
        if (res.status === 403 || res.status === 429) {
          return null;
        }
        if (!res.ok) {
          if (attempt < maxAttempts) {
            await new Promise((r) => window.setTimeout(r, 600 * attempt));
            continue;
          }
          return null;
        }
        const data = await res.json();
        if (data?.ok && typeof data.token === 'string' && typeof data.sessionId === 'string') {
          const next: ShieldSessionState = {
            sessionId: data.sessionId,
            token: data.token,
            keyEpoch: Number(data.keyEpoch) || 1,
            expiresAtMs: Number(data.expiresAtMs) || Date.now() + 3_600_000,
          };
          activeSession = next;
          return next;
        }
        return null;
      } catch {
        if (attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 600 * attempt));
          continue;
        }
        return null;
      }
    }
    return null;
  })().finally(() => {
    inflightSessionPromise = null;
  });

  return inflightSessionPromise;
}

export function buildShieldHeaders(extraHeaders?: HeadersInit): Headers {
  const headers = new Headers(extraHeaders);
  const current = getOperatorShieldSession();
  if (current?.token) {
    headers.set('X-Shadow-Session', current.token);
  }
  headers.set('X-Shadow-Operator', 'Mateusz Mitek');
  return headers;
}

export function buildAuthenticatedWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live-transmission`;
}

export function buildAuthenticatedWsProtocols(): string[] {
  const current = getOperatorShieldSession();
  return current?.token ? ['shadow-session', `shadow-token.${current.token}`] : [];
}

export async function shieldFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const target = new URL(input instanceof Request ? input.url : String(input), window.location.href);
  if (target.origin !== window.location.origin) throw new Error('Token operatora nie może być wysyłany poza bieżący origin.');
  if (!getOperatorShieldSession()) {
    await (restoreOperatorShieldSession().then((s) => s ?? ensureOperatorShieldSession('Mateusz Mitek')));
  }
  const headers = buildShieldHeaders(init?.headers);
  const res = await fetch(input, {
    ...init,
    headers,
    redirect: 'error',
    mode: 'same-origin',
  });
  if (res.status === 403) {
    try {
      const cloned = res.clone();
      const body = (await cloned.json()) as { lockedByOperator?: boolean; reasonCode?: string; authRequired?: boolean };
      if (body.authRequired || body.lockedByOperator) {
        if (headers.get('X-Shadow-Session') === (activeSession?.token ?? null)) {
          activeSession = null;
        }
        const restored = await restoreOperatorShieldSession();
        let recovered = restored;
        let authInfo: ShieldAuthModeInfo | null = null;
        if (!recovered) {
          authInfo = await fetchShieldAuthMode(init?.signal ?? undefined);
          if (authInfo.ok && authInfo.mode === 'loopback') {
            recovered = await ensureOperatorShieldSession('Mateusz Mitek');
          }
        }
        if (recovered) {
          const retryHeaders = buildShieldHeaders(init?.headers);
          return fetch(input, {
            ...init,
            headers: retryHeaders,
            redirect: 'error',
            mode: 'same-origin',
          });
        }
        if (!authInfo || (authInfo.ok && !authInfo.networkError)) {
          notifyAuthenticationRequired();
        }
      }
    } catch {
      // keep original 403 response
    }
  }
  return res;
}

export async function rotateOperatorShieldKeys(): Promise<{
  ok: boolean;
  keyEpoch?: number;
  session?: ShieldSessionState | null;
  audit?: unknown;
  error?: string;
}> {
  try {
    const res = await shieldFetch('/api/security/rotate-keys', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : 'Nie udało się obrócić kluczy sesji.',
      };
    }
    if (data.session && typeof data.session.token === 'string' && typeof data.session.sessionId === 'string') {
      const next: ShieldSessionState = {
        sessionId: data.session.sessionId,
        token: data.session.token,
        keyEpoch: Number(data.session.keyEpoch) || Number(data.keyEpoch) || 1,
        expiresAtMs: Number(data.session.expiresAtMs) || Date.now() + 3_600_000,
      };
      activeSession = next;
      return { ok: true, keyEpoch: next.keyEpoch, session: next, audit: data.audit };
    }
    return { ok: true, keyEpoch: Number(data.keyEpoch) || undefined, session: null, audit: data.audit };
  } catch {
    return { ok: false, error: 'Błąd połączenia podczas rotacji kluczy sesji.' };
  }
}
