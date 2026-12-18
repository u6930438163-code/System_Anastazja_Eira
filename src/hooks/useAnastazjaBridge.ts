import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import {
  buildAuthenticatedWsProtocols,
  buildAuthenticatedWsUrl,
  fetchShieldAuthMode,
  getOperatorShieldSession,
  notifyAuthenticationRequired,
  restoreOperatorShieldSession,
  rotateOperatorShieldKeys,
  setOperatorShieldSession,
  shieldFetch,
  type ShieldSessionState,
} from '../core/clientShieldSession';
import type {
  AiStudioProjectSnapshot,
  BridgeChannelMode,
  BridgeChatMessage,
  ChatChannelId,
  ChatEngineMode,
  ChatInteractionMode,
  DoubleVpnPatch,
  Mitek1BridgeConfig,
  MitekBridgeState,
  SecurityAuditSnapshot,
  ShadowVmGpuMode,
  ShadowVmSchedulerPolicy,
  ShadowVmVsyncMode,
  SolarUnitCategory,
  WsServerMessage,
} from '../types/mitekBridge';
import { mergePendingOptimisticMessages } from '../core/chatStateReconciler';

export interface BridgeConfigPatch {
  channelMode?: BridgeChannelMode;
  powerPct?: number;
  frequencyMhz?: number;
  shieldActive?: boolean;
}

export function useAnastazjaBridge() {
  const [state, setState] = useState<MitekBridgeState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [sendingChat, setSendingChat] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [securityAudit, setSecurityAudit] = useState<SecurityAuditSnapshot | null>(null);
  const [subagentProjectSnapshot, setSubagentProjectSnapshot] = useState<AiStudioProjectSnapshot | null>(null);
  const [lastOsOutput, setLastOsOutput] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectingRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const fallbackPollTimerRef = useRef<number | null>(null);
  const wsBackoffAttemptRef = useRef(0);
  const fallbackPollAttemptRef = useRef(0);
  const fetchStateInflightRef = useRef<AbortController | null>(null);
  const auditInflightRef = useRef<AbortController | null>(null);
  const subagentInflightRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const pendingOptimisticRef = useRef<BridgeChatMessage[]>([]);
  const activeChannelRef = useRef<ChatChannelId>('all');

  const latestRevision = useRef(-1);
  const applyServerState = useCallback((next: MitekBridgeState) => {
    // A delayed HTTP result must not bring back messages cleared by a newer WS frame.
    if (next.syncRevision < latestRevision.current) return;
    latestRevision.current = next.syncRevision;
    if (next.activeChatChannel) {
      activeChannelRef.current = next.activeChatChannel;
    }
    const { merged, remainingPending } = mergePendingOptimisticMessages(
      next.chatMessages,
      pendingOptimisticRef.current,
    );
    pendingOptimisticRef.current = remainingPending;
    const reconciledNext: MitekBridgeState =
      merged === next.chatMessages ? next : { ...next, chatMessages: merged };

    setState((prev) => {
      if (
        !prev ||
        reconciledNext.syncRevision >= prev.syncRevision
      ) {
        return reconciledNext;
      }
      return prev;
    });
  }, []);

  const refreshSecurityAudit = useCallback(async () => {
    if (auditInflightRef.current || !mountedRef.current) return;
    const controller = new AbortController();
    auditInflightRef.current = controller;
    try {
      const res = await shieldFetch('/api/security/audit', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data.audit && mountedRef.current && !controller.signal.aborted) {
        setSecurityAudit(data.audit as SecurityAuditSnapshot);
      }
    } catch {
      // ignore transient poll or abort error
    } finally {
      if (auditInflightRef.current === controller) {
        auditInflightRef.current = null;
      }
    }
  }, []);

  const refreshSubagentStatus = useCallback(async () => {
    if (subagentInflightRef.current || !mountedRef.current) return;
    const controller = new AbortController();
    subagentInflightRef.current = controller;
    try {
      const res = await shieldFetch('/api/subagent/anastazja_os/status', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data.projectSnapshot && mountedRef.current && !controller.signal.aborted) {
        setSubagentProjectSnapshot(data.projectSnapshot as AiStudioProjectSnapshot);
      }
    } catch {
      // ignore transient poll or abort error
    } finally {
      if (subagentInflightRef.current === controller) {
        subagentInflightRef.current = null;
      }
    }
  }, []);

  const fetchState = useCallback(async (): Promise<boolean> => {
    if (!mountedRef.current) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMessage('Brak połączenia z siecią (tryb offline). Synchronizacja wznowi się automatycznie.');
      setLoading(false);
      return false;
    }
    if (fetchStateInflightRef.current) return false;
    const controller = new AbortController();
    fetchStateInflightRef.current = controller;
    try {
      const res = await shieldFetch('/api/bridge/state', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted || !mountedRef.current) return false;
      if (res.ok && data?.ok && data.state) {
        applyServerState(data.state as MitekBridgeState);
        setErrorMessage(null);
        void refreshSecurityAudit();
        void refreshSubagentStatus();
        return true;
      }
      if (data?.error) {
        setErrorMessage(String(data.error));
      }
      return false;
    } catch {
      if (!controller.signal.aborted && mountedRef.current) {
        setErrorMessage(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'Brak połączenia z siecią (tryb offline). Synchronizacja wznowi się automatycznie.'
            : 'Chwilowy brak łączności z kontrolerem Anastazja_Os. Ponawianie w tle…',
        );
      }
      return false;
    } finally {
      if (fetchStateInflightRef.current === controller) {
        fetchStateInflightRef.current = null;
      }
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [applyServerState, refreshSecurityAudit, refreshSubagentStatus]);

  const clearFallbackPoll = useCallback(() => {
    if (fallbackPollTimerRef.current !== null) {
      window.clearTimeout(fallbackPollTimerRef.current);
      fallbackPollTimerRef.current = null;
    }
  }, []);

  const scheduleFallbackPoll = useCallback(
    (isCancelled?: () => boolean) => {
      clearFallbackPoll();
      if (!mountedRef.current || isCancelled?.()) return;
      if (wsRef.current?.readyState === WebSocket.OPEN) return;
      const attempt = Math.min(fallbackPollAttemptRef.current, 3);
      const delayMs = [10_000, 15_000, 22_000, 30_000][attempt];
      fallbackPollTimerRef.current = window.setTimeout(() => {
        fallbackPollTimerRef.current = null;
        if (!mountedRef.current || isCancelled?.()) return;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          fallbackPollAttemptRef.current = 0;
          return;
        }
        if (
          (typeof navigator !== 'undefined' && navigator.onLine === false) ||
          (typeof document !== 'undefined' && document.visibilityState === 'hidden')
        ) {
          scheduleFallbackPoll(isCancelled);
          return;
        }
        void fetchState().then((ok) => {
          fallbackPollAttemptRef.current = ok ? 0 : Math.min(fallbackPollAttemptRef.current + 1, 3);
          if (mountedRef.current && !isCancelled?.() && wsRef.current?.readyState !== WebSocket.OPEN) {
            scheduleFallbackPoll(isCancelled);
          }
        });
      }, delayMs);
    },
    [clearFallbackPoll, fetchState],
  );

  const connectWebSocket = useCallback(async (isCancelled?: () => boolean) => {
    if (!mountedRef.current || isCancelled?.() || wsConnectingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
    const existing = wsRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return;
    }

    wsConnectingRef.current = true;
    try {
      const session =
        getOperatorShieldSession() ??
        (await restoreOperatorShieldSession());
      if (!session || !mountedRef.current || isCancelled?.()) return;

      const latest = wsRef.current;
      if (latest && (latest.readyState === WebSocket.OPEN || latest.readyState === WebSocket.CONNECTING)) {
        return;
      }

      const protocols = buildAuthenticatedWsProtocols();
      const ws = new WebSocket(buildAuthenticatedWsUrl(), protocols);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current || isCancelled?.()) {
          ws.close();
          return;
        }
        wsBackoffAttemptRef.current = 0;
        fallbackPollAttemptRef.current = 0;
        clearFallbackPoll();
        setWsConnected(true);
        setErrorMessage((prev) =>
          prev && /łączności|offline|siecią/i.test(prev) ? null : prev,
        );
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws || !mountedRef.current || isCancelled?.()) return;
        try {
          const msg = JSON.parse(String(event.data)) as WsServerMessage;
          if (msg.type === 'sync:init' || msg.type === 'bridge:state' || msg.type === 'chat:append' || msg.type === 'chat:sync') {
            if (msg.state) {
              startTransition(() => {
                applyServerState(msg.state);
                setLoading(false);
              });
              if (msg.type === 'sync:init') {
                void refreshSecurityAudit();
                void refreshSubagentStatus();
              }
            }
          } else if (msg.type === 'error' && msg.message) {
            setErrorMessage(msg.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current !== ws || !mountedRef.current || isCancelled?.()) return;
        wsRef.current = null;
        setWsConnected(false);

        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return;
        }

        const backoffDelays = [1500, 3000, 6000, 12000, 20000];
        const nextDelay = backoffDelays[Math.min(wsBackoffAttemptRef.current, backoffDelays.length - 1)];
        wsBackoffAttemptRef.current = Math.min(wsBackoffAttemptRef.current + 1, backoffDelays.length - 1);

        if (event.code === 4403 || event.code === 4404) {
          reconnectTimerRef.current = window.setTimeout(() => {
            reconnectTimerRef.current = null;
            if (!mountedRef.current || isCancelled?.() || wsRef.current) return;
            void (async () => {
              const current = getOperatorShieldSession();
              if (current && current.sessionId !== session.sessionId) {
                void connectWebSocket(isCancelled);
                return;
              }
              setOperatorShieldSession(null);
              const restored = await restoreOperatorShieldSession();
              if (restored) {
                void connectWebSocket(isCancelled);
                return;
              }
              const authInfo = await fetchShieldAuthMode();
              if (!authInfo.ok && authInfo.networkError) {
                scheduleFallbackPoll(isCancelled);
                reconnectTimerRef.current = window.setTimeout(() => {
                  reconnectTimerRef.current = null;
                  void connectWebSocket(isCancelled);
                }, nextDelay);
                return;
              }
              notifyAuthenticationRequired();
            })();
          }, Math.min(nextDelay, 3000));
          return;
        }

        scheduleFallbackPoll(isCancelled);
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          void connectWebSocket(isCancelled);
        }, nextDelay);
      };
    } finally {
      wsConnectingRef.current = false;
    }
  }, [applyServerState, clearFallbackPoll, scheduleFallbackPoll, refreshSecurityAudit, refreshSubagentStatus]);

  useEffect(() => {
    let cancelled = false;
    mountedRef.current = true;
    const isCancelled = () => cancelled;

    // sync:init contains the complete snapshot. Fall back to HTTP on slow or blocked upgrades.
    void connectWebSocket(isCancelled);
    const bootstrapTimer = window.setTimeout(() => {
      if (!cancelled && latestRevision.current < 0) void fetchState();
    }, 650);

    const handleOffline = () => {
      if (cancelled) return;
      clearFallbackPoll();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      setErrorMessage('Brak połączenia z siecią (tryb offline). Synchronizacja wznowi się automatycznie.');
    };

    const handleOnline = () => {
      if (cancelled) return;
      wsBackoffAttemptRef.current = 0;
      fallbackPollAttemptRef.current = 0;
      setErrorMessage((prev) => (prev && /offline|siecią|łączności/i.test(prev) ? null : prev));
      void fetchState().then(() => {
        if (!cancelled) {
          void connectWebSocket(isCancelled);
        }
      });
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    const pingTimer = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping', t0: Date.now() }));
      }
    }, 15_000);

    return () => {
      cancelled = true;
      mountedRef.current = false;
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(pingTimer);
      window.clearTimeout(bootstrapTimer);
      clearFallbackPoll();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      fetchStateInflightRef.current?.abort();
      fetchStateInflightRef.current = null;
      auditInflightRef.current?.abort();
      auditInflightRef.current = null;
      subagentInflightRef.current?.abort();
      subagentInflightRef.current = null;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [clearFallbackPoll, connectWebSocket, fetchState]);

  const postAction = useCallback(
    async (actionKey: string, url: string, body?: unknown): Promise<boolean> => {
      setBusyAction(actionKey);
      setErrorMessage(null);
      try {
        const res = await shieldFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body !== undefined ? JSON.stringify(body) : '{}',
        });
        const data = await res.json().catch(() => ({}));
        if (data?.rotatedSession && typeof data.rotatedSession.token === 'string') {
          setOperatorShieldSession(data.rotatedSession as ShieldSessionState);
        }
        if (data?.state) {
          applyServerState(data.state as MitekBridgeState);
        }
        if (data?.projectSnapshot && mountedRef.current) {
          setSubagentProjectSnapshot(data.projectSnapshot as AiStudioProjectSnapshot);
        }
        if (
          typeof data?.reply === 'string' &&
          (url.startsWith('/api/os/') || url.startsWith('/api/subagent/') || url.startsWith('/api/anastazja/'))
        ) {
          setLastOsOutput(data.reply);
        }
        if (!res.ok || !data?.ok) {
          setErrorMessage(typeof data?.error === 'string' ? data.error : 'Operacja odrzucona przez Anastazja_Os.');
          return false;
        }
        return true;
      } catch {
        setErrorMessage('Błąd połączenia z kontrolerem systemu Anastazja_Os.');
        return false;
      } finally {
        if (mountedRef.current) {
          setBusyAction(null);
        }
      }
    },
    [applyServerState]
  );

  const connectBridge = useCallback(
    (opts?: Partial<Pick<Mitek1BridgeConfig, 'channelMode' | 'powerPct' | 'frequencyMhz'>>) =>
      postAction('connect', '/api/bridge/connect', opts ?? {}),
    [postAction]
  );

  const disconnectBridge = useCallback(
    () => postAction('disconnect', '/api/bridge/disconnect', {}),
    [postAction]
  );

  const updateBridgeConfig = useCallback(
    (patch: BridgeConfigPatch) => postAction('config', '/api/bridge/config', patch),
    [postAction]
  );

  const pingBridge = useCallback(
    () => postAction('ping', '/api/bridge/ping', {}),
    [postAction]
  );

  const patchDoubleVpn = useCallback(
    (patch: DoubleVpnPatch) => postAction('vpn', '/api/security/double-vpn', patch),
    [postAction]
  );

  const configureEbonHawkVpn = useCallback(
    () => postAction('vpn-ebon-hawk', '/api/security/double-vpn/ebon-hawk', {}),
    [postAction]
  );

  const setAirGap = useCallback(
    (active: boolean) => postAction('airgap', '/api/security/airgap', { active }),
    [postAction]
  );

  const sendChatMessage = useCallback(
    async (
      rawText: string,
      channel?: ChatChannelId,
      engineMode?: ChatEngineMode,
      chatMode?: ChatInteractionMode,
      attachments?: File[],
    ): Promise<boolean> => {
      const text = rawText.trim();
      if (!text) return false;
      const optimisticId = `opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const targetChannel: ChatChannelId = channel ?? activeChannelRef.current ?? 'all';
      const optimisticMsg: BridgeChatMessage = {
        id: optimisticId,
        role: 'operator',
        senderName: 'Mateusz Mitek',
        participantId: 'operator',
        channel: targetChannel,
        content: text,
        ts: new Date().toISOString(),
      };
      pendingOptimisticRef.current = [...pendingOptimisticRef.current, optimisticMsg];
      setSendingChat(true);
      setErrorMessage(null);
      setState((prev) =>
        prev
          ? {
              ...prev,
              chatMessages: [...prev.chatMessages, optimisticMsg],
            }
          : prev,
      );
      try {
        const message = JSON.stringify({ text, operatorName: 'Mateusz Mitek', channel: targetChannel, engineMode, chatMode });
        const form = attachments?.length ? new FormData() : null;
        if (form && attachments) {
          form.append('message', message);
          for (const file of attachments) form.append('files', file);
        }
        const res = await shieldFetch('/api/chat/send', {
          method: 'POST',
          headers: form ? undefined : { 'Content-Type': 'application/json' },
          body: form ?? message,
        });
        const data = await res.json().catch(() => ({}));
        if (data?.rotatedSession && typeof data.rotatedSession.token === 'string') {
          setOperatorShieldSession(data.rotatedSession as ShieldSessionState);
        }
        // Server has responded (and already persisted userMessage); remove local optimistic placeholder
        pendingOptimisticRef.current = pendingOptimisticRef.current.filter(
          (m) => m.id !== optimisticId,
        );
        if (data?.state) {
          applyServerState(data.state as MitekBridgeState);
        }
        if (!res.ok || !data?.ok) {
          if (!data?.state) {
            setState((prev) =>
              prev
                ? { ...prev, chatMessages: prev.chatMessages.filter((m) => m.id !== optimisticId) }
                : prev,
            );
          }
          setErrorMessage(typeof data?.error === 'string' ? data.error : 'Nie udało się wysłać wiadomości na czat.');
          return false;
        }
        return true;
      } catch {
        // Re-fetch authoritative state in case server persisted the message before connection dropped
        pendingOptimisticRef.current = pendingOptimisticRef.current.filter(
          (m) => m.id !== optimisticId,
        );
        setState((prev) =>
          prev
            ? { ...prev, chatMessages: prev.chatMessages.filter((m) => m.id !== optimisticId) }
            : prev,
        );
        void fetchState();
        setErrorMessage('Przerwano komunikację czatu z systemem Anastazja_Os.');
        return false;
      } finally {
        if (mountedRef.current) {
          setSendingChat(false);
        }
      }
    },
    [applyServerState, fetchState]
  );

  const updateChatConfig = useCallback(
    (patch: { channel?: ChatChannelId; engineMode?: ChatEngineMode }) => {
      if (patch.channel) {
        activeChannelRef.current = patch.channel;
      }
      return postAction('chat-config', '/api/chat/config', patch);
    },
    [postAction]
  );

  const clearChat = useCallback(
    () => {
      pendingOptimisticRef.current = [];
      return postAction('clear-chat', '/api/chat/clear', {});
    },
    [postAction]
  );

  const connectAnastazjaSubagent = useCallback(
    async (): Promise<boolean> => {
      const ok = await postAction('subagent-connect', '/api/subagent/anastazja_os/connect', {});
      void refreshSecurityAudit();
      void refreshSubagentStatus();
      return ok;
    },
    [postAction, refreshSecurityAudit, refreshSubagentStatus]
  );

  const executeSubagentCommand = useCallback(
    async (command: string): Promise<boolean> => {
      const ok = await postAction('subagent', '/api/subagent/anastazja_os/execute', { command });
      void refreshSecurityAudit();
      return ok;
    },
    [postAction, refreshSecurityAudit]
  );

  const setSubagentAutonomy = useCallback(
    (enabled: boolean) => postAction('autonomy', '/api/subagent/autonomy', { enabled }),
    [postAction]
  );

  const runAutonomyCycle = useCallback(
    () => postAction('autonomy-run', '/api/subagent/autonomy/run', {}),
    [postAction]
  );

  const runEvolutionAction = useCallback(
    (action: 'enable' | 'disable' | 'cycle') =>
      postAction('evolution', '/api/anastazja/evolution', { action }),
    [postAction]
  );

  const configureSolarDefense = useCallback(
    (patch: {
      active?: boolean;
      earthStealthMode?: boolean;
      offWorldArrivalLockdown?: boolean;
      autoProvisionSshMcp?: boolean;
      patrolCadenceSec?: number;
      targetTotalUnits?: number;
    }) => postAction('solar-plan', '/api/solar-defense/plan', patch),
    [postAction]
  );

  const addSolarUnits = useCallback(
    (
      count = 1,
      options?: { category?: SolarUnitCategory; callsign?: string; sector?: string; orbitAu?: number },
    ) =>
      postAction('solar-add', '/api/solar-defense/units/add', {
        count,
        ...(options?.category ? { category: options.category } : {}),
        ...(options?.callsign ? { callsign: options.callsign } : {}),
        ...(options?.sector ? { sector: options.sector } : {}),
        ...(typeof options?.orbitAu === 'number' ? { orbitAu: options.orbitAu } : {}),
      }),
    [postAction]
  );

  const syncSolarSshMcp = useCallback(
    () => postAction('solar-sync-mesh', '/api/solar-defense/sync-ssh-mcp', {}),
    [postAction]
  );

  const updateSolarUnitStatus = useCallback(
    (unitId: string, status: 'patrolling' | 'cloaked_standby' | 'intercepting' | 'maintenance' | 'transferred') =>
      postAction('solar-unit', '/api/solar-defense/units/status', { unitId, status }),
    [postAction]
  );

  const transferSolarUnit = useCallback(
    (unitId: string, recipient: string) =>
      postAction('solar-transfer', '/api/solar-defense/units/transfer', { unitId, recipient }),
    [postAction]
  );

  const recallSolarUnit = useCallback(
    (unitId: string) =>
      postAction('solar-recall', '/api/solar-defense/units/recall', { unitId }),
    [postAction]
  );

  const runSolarPatrol = useCallback(
    () => postAction('solar-patrol', '/api/solar-defense/patrol', {}),
    [postAction]
  );

  const simulateSolarIntercept = useCallback(
    () => postAction('solar-intercept', '/api/solar-defense/intercept-test', {}),
    [postAction]
  );

  const rotateSecurityKeys = useCallback(async (): Promise<boolean> => {
    setBusyAction('rotate-keys');
    setErrorMessage(null);
    try {
      const rotated = await rotateOperatorShieldKeys();
      if (!rotated.ok) {
        setErrorMessage(rotated.error ?? 'Nie udało się obrócić kluczy sesji.');
        return false;
      }
      if (rotated.audit) {
        setSecurityAudit(rotated.audit as SecurityAuditSnapshot);
      } else {
        void refreshSecurityAudit();
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      void connectWebSocket();
      return true;
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  }, [connectWebSocket, refreshSecurityAudit]);

  const runOsCommand = useCallback(
    async (command: string): Promise<boolean> => {
      const ok = await postAction('os-cmd', '/api/os/command', { command });
      void refreshSecurityAudit();
      return ok;
    },
    [postAction, refreshSecurityAudit]
  );

  const manageOsProcess = useCallback(
    (identifier: string, operation: 'start' | 'stop' | 'restart' | 'spawn') =>
      postAction('os-proc', '/api/os/process', { identifier, operation }),
    [postAction]
  );

  const mutateOsVfs = useCallback(
    (action: 'mkdir' | 'write' | 'delete', targetPath: string, content?: string) =>
      postAction('os-vfs', '/api/os/vfs', { action, path: targetPath, content }),
    [postAction]
  );

  const purgeLegacyProject = useCallback(async (): Promise<boolean> => {
    const ok = await postAction('os-purge', '/api/anastazja/dematerialize-legacy', {});
    void refreshSecurityAudit();
    return ok;
  }, [postAction, refreshSecurityAudit]);

  const configureOsResources = useCallback(
    (patch: {
      dynamicEnabled?: boolean;
      schedulerPolicy?: ShadowVmSchedulerPolicy;
      vcpuMin?: number;
      vcpuMax?: number;
      vcpuAllocated?: number;
      memoryMinMb?: number;
      memoryMaxMb?: number;
      memoryAllocatedMb?: number;
      ballooningEnabled?: boolean;
      gpuAssigned?: boolean;
      gpuCount?: number;
      gpuMode?: ShadowVmGpuMode;
    }) => postAction('os-resources', '/api/os/resources', patch),
    [postAction],
  );

  const rebalanceOsResources = useCallback(
    () => postAction('os-rebalance', '/api/os/resources/rebalance', {}),
    [postAction],
  );

  const configureOsDisplay = useCallback(
    (patch: {
      width?: number;
      height?: number;
      refreshRateHz?: number;
      targetFps?: number;
      vsync?: ShadowVmVsyncMode;
      gpuAccelerated?: boolean;
      scalePct?: number;
    }) => postAction('os-display', '/api/os/display', patch),
    [postAction],
  );

  const projectInSphere = useCallback(
    (input: string) => postAction('sphere-project', '/api/anastazja/sphere/project', { input }),
    [postAction],
  );

  const togglePinChatMessage = useCallback(
    (messageId: string) => postAction('chat-pin', '/api/chat/pin', { messageId }),
    [postAction],
  );

  const runAiAccountAction = useCallback(
    (payload: {
      kind: 'note' | 'switch' | 'sync_memory' | 'inspect';
      targetAccount?: 'anastazja_ai' | 'mateusz';
      content?: string;
    }) => postAction('ai-account', '/api/os/ai-account/action', payload),
    [postAction],
  );

  const connectEarthAll = useCallback(
    () => postAction('earth-connect', '/api/earth/connect', {}),
    [postAction],
  );

  const pulseEarthKeepAlive = useCallback(
    () => postAction('earth-keepalive', '/api/earth/keepalive', {}),
    [postAction],
  );

  const configureEarth = useCallback(
    (patch: {
      keepAliveContinuous?: boolean;
      internetEnabled?: boolean;
      binaryElectricEnabled?: boolean;
      boostNodeId?: string;
    }) => postAction('earth-config', '/api/earth/configure', patch),
    [postAction],
  );

  return {
    state,
    loading,
    busyAction,
    sendingChat,
    wsConnected,
    errorMessage,
    securityAudit,
    subagentProjectSnapshot,
    lastOsOutput,
    clearError: () => setErrorMessage(null),
    connectBridge,
    disconnectBridge,
    updateBridgeConfig,
    pingBridge,
    patchDoubleVpn,
    configureEbonHawkVpn,
    setAirGap,
    sendChatMessage,
    updateChatConfig,
    clearChat,
    togglePinChatMessage,
    runAiAccountAction,
    connectEarthAll,
    pulseEarthKeepAlive,
    configureEarth,
    connectAnastazjaSubagent,
    executeSubagentCommand,
    setSubagentAutonomy,
    runAutonomyCycle,
    runEvolutionAction,
    configureSolarDefense,
    addSolarUnits,
    syncSolarSshMcp,
    updateSolarUnitStatus,
    transferSolarUnit,
    recallSolarUnit,
    runSolarPatrol,
    simulateSolarIntercept,
    refreshSecurityAudit,
    refreshSubagentStatus,
    rotateSecurityKeys,
    runOsCommand,
    manageOsProcess,
    mutateOsVfs,
    purgeLegacyProject,
    configureOsResources,
    rebalanceOsResources,
    configureOsDisplay,
    projectInSphere,
  };
}
