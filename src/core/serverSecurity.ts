import type { IncomingMessage } from 'node:http';
import type { BridgeChatMessage } from '../types/mitekBridge.ts';
import { createVpnIngress, hasForwardingHeaders, isValidExit, normalizeIp } from './vpnIngress.ts';

type Peer = Pick<IncomingMessage, 'headers'> & {
  socket: { remoteAddress?: string; localAddress?: string };
};

function localAuthority(host: string | undefined, port: number): boolean {
  const name = host?.toLowerCase();
  return ['localhost', '127.0.0.1', '[::1]'].some(
    (addr) => name === addr + ':' + port || (port === 80 && name === addr)
  );
}

export function isDirectLoopbackRequest(req: Peer, port: number): boolean {
  const address = normalizeIp(req.socket.remoteAddress);
  return (address === '127.0.0.1' || address === '::1') &&
    !hasForwardingHeaders(req) && localAuthority(req.headers.host, port);
}

function previewOrigin(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.origin !== raw || url.hostname.includes('*')) {
    throw new Error('SHADOW_PREVIEW_ORIGIN must be one exact HTTPS origin without a trailing slash.');
  }
  return url;
}

function detectAiStudioPreviewOrigins(env: NodeJS.ProcessEnv): URL[] {
  if (!/^\d{2,5}$/.test(env.NGINX_PORT?.trim() || '')) return [];
  if (!/^\d{2,5}$/.test(env.CONTROL_PLANE_PORT?.trim() || '')) return [];
  const kService = env.K_SERVICE?.trim() || '';
  if (!/^ais-(?:dev|pre)-[a-z0-9-]+$/i.test(kService)) return [];
  const serviceSuffix = kService.replace(/^ais-(?:dev|pre)-/i, '').toLowerCase();
  const allowedPrefixes = [`ais-dev-${serviceSuffix}-`, `ais-pre-${serviceSuffix}-`];
  const seen = new Set<string>();
  const origins: URL[] = [];
  const addValidOrigin = (raw: string) => {
    if (!/^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(raw)) return;
    const url = previewOrigin(raw);
    const hostLower = url.host.toLowerCase();
    if (!allowedPrefixes.some((prefix) => hostLower.startsWith(prefix))) return;
    if (!seen.has(url.origin)) {
      seen.add(url.origin);
      origins.push(url);
    }
  };
  for (const rawCandidate of [env.APP_URL, env.SHARED_APP_URL]) {
    const raw = rawCandidate?.trim() || '';
    addValidOrigin(raw);
    if (/^https:\/\/ais-dev-/i.test(raw)) {
      addValidOrigin(raw.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-'));
    } else if (/^https:\/\/ais-pre-/i.test(raw)) {
      addValidOrigin(raw.replace(/^https:\/\/ais-pre-/i, 'https://ais-dev-'));
    }
  }
  return origins;
}

// Pin the ingress mode once. A missing or expired VPN proof can never select a weaker mode.
export function createIngressPolicy(port: number, isolated: boolean, env: NodeJS.ProcessEnv) {
  const vpn = isolated || Boolean(env.SHADOW_VPN_EXIT_IP?.trim()) || env.SHADOW_REQUIRE_DOUBLE_VPN === '1';
  const preview = env.SHADOW_PREVIEW_ORIGIN?.trim() || '';
  const proxy = normalizeIp(env.SHADOW_PREVIEW_PROXY_IP?.trim());
  const customProxy = Boolean(preview || env.SHADOW_PREVIEW_PROXY_IP?.trim());
  const aistudioOrigins = !vpn && !customProxy ? detectAiStudioPreviewOrigins(env) : [];
  const aistudioPreview = aistudioOrigins.length > 0;
  const remote = vpn || customProxy || aistudioPreview;
  const strongToken = /^[!-~]{32,256}$/.test(env.SHADOW_ADMIN_TOKEN?.trim() || '');
  if (env.SHADOW_ADMIN_TOKEN?.trim() && !remote && !/^[!-~]{12,256}$/.test(env.SHADOW_ADMIN_TOKEN.trim())) {
    throw new Error('Use a random local SHADOW_ADMIN_TOKEN (12-256 ASCII characters).');
  }
  if (remote && !aistudioPreview && !strongToken) throw new Error('Remote access requires a random SHADOW_ADMIN_TOKEN (32-256 ASCII characters).');
  if (vpn && (preview || proxy)) throw new Error('VPN and preview ingress are mutually exclusive.');
  if (vpn && (!isolated || !isValidExit(env.SHADOW_VPN_EXIT_IP))) {
    throw new Error('VPN access requires host isolation and SHADOW_VPN_EXIT_IP.');
  }
  if (customProxy && (!preview || !proxy || ['0.0.0.0', '::'].includes(proxy))) {
    throw new Error('Preview requires SHADOW_PREVIEW_ORIGIN and SHADOW_PREVIEW_PROXY_IP.');
  }
  const expected = preview ? previewOrigin(preview) : null;
  const matchesVpnExit = createVpnIngress(env.SHADOW_VPN_EXIT_IP, strongToken);
  const localProxy = proxy === '127.0.0.1' || proxy === '::1';
  const address = vpn ? normalizeIp(env.SHADOW_VPN_EXIT_IP?.trim()) : proxy;
  const bind = !remote || aistudioPreview ? '127.0.0.1' : localProxy ? proxy! : address?.includes(':') ? '::' : '0.0.0.0';

  function originFor(req: Peer): string | null {
    const host = req.headers.host?.toLowerCase();
    if (!host) return null;
    if (vpn) {
      // Only a direct connection to this server's address inside WireGuard.
      const ip = normalizeIp(req.socket.localAddress);
      if (!ip || !matchesVpnExit(req)) return null;
      const addr = ip.includes(':') ? '[' + ip + ']' : ip;
      if (host !== addr + ':' + port && !(port === 80 && host === addr)) return null;
    } else if (expected) {
      if (normalizeIp(req.socket.remoteAddress) !== proxy ||
          req.headers['x-forwarded-proto'] !== 'https' || req.headers.forwarded !== undefined) return null;
      const forwarded = req.headers['x-forwarded-host'];
      if (forwarded !== undefined && forwarded !== expected.host) return null;
      if (host !== expected.host && !(localAuthority(host, port) && forwarded === expected.host)) return null;
      return expected.origin;
    } else if (aistudioPreview) {
      if (isDirectLoopbackRequest(req, port)) {
        return new URL('http://' + host).origin;
      }
      const peerIp = normalizeIp(req.socket.remoteAddress);
      const rawProto = req.headers['x-forwarded-proto'];
      const proto = typeof rawProto === 'string' ? rawProto.trim().toLowerCase() : '';
      // Cloud Run GFE attaches a standard RFC 7239 Forwarded header that container nginx passes through;
      // we ignore Forwarded and strictly verify the loopback nginx peer plus nginx-overwritten X-Forwarded-* headers.
      if ((peerIp !== '127.0.0.1' && peerIp !== '::1') || proto !== 'https') {
        return null;
      }
      const rawForwarded = req.headers['x-forwarded-host'];
      if (rawForwarded !== undefined && typeof rawForwarded !== 'string') return null;
      const forwarded = typeof rawForwarded === 'string'
        ? rawForwarded.trim().toLowerCase().replace(/:443$/, '')
        : undefined;
      const normalizedHost = host.replace(/:443$/, '');
      const matched = aistudioOrigins.find((item) =>
        (forwarded === undefined || forwarded === item.host) &&
        (normalizedHost === item.host || (localAuthority(host, port) && forwarded === item.host))
      );
      return matched ? matched.origin : null;
    } else if (!isDirectLoopbackRequest(req, port)) {
      return null;
    }
    return new URL('http://' + host).origin;
  }

  return {
    bind, vpn, remote, setupRequired: remote && !strongToken, preview: Boolean(expected) || aistudioPreview, aistudioPreview,
    allows(req: Peer, requireOrigin = false): boolean {
      const expectedOrigin = originFor(req);
      const origin = req.headers.origin;
      return expectedOrigin !== null &&
        (origin === undefined ? !requireOrigin : origin === expectedOrigin);
    },
  };
}

export function sanitizeServerChatHistory(
  messages: BridgeChatMessage[],
  maxMessages = 60
): BridgeChatMessage[] {
  if (!Array.isArray(messages)) return [];
  const seen = new Set<string>();
  const valid: BridgeChatMessage[] = [];
  for (const msg of messages) {
    if (!msg || typeof msg.id !== 'string' || !msg.id || typeof msg.content !== 'string') continue;
    if (msg.channel !== undefined && !['all', 'eira', 'linux_shadow_si_vm', 'mitek_1'].includes(msg.channel)) continue;
    if (msg.participantId !== undefined) {
      const expectedRole = msg.participantId === 'operator' ? 'operator' :
        msg.participantId === 'system' ? 'system' :
        ['eira', 'linux_shadow_si_vm', 'mitek_1'].includes(msg.participantId) ? 'subagent' : null;
      if (expectedRole !== msg.role) continue;
    } else if (!['operator', 'system', 'subagent'].includes(msg.role)) continue;
    if (msg.role === 'subagent' && msg.participantId && msg.channel && msg.channel !== 'all' && msg.channel !== msg.participantId) continue;
    if (seen.has(msg.id)) continue;
    seen.add(msg.id);
    valid.push(msg);
  }
  return valid.slice(-maxMessages);
}
