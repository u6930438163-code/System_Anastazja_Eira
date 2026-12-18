import type {
  BridgeActionRecord,
  EbonHawkHyperdriveState,
  MitekBridgeState,
  ShadowVmOsFileEntry,
  ShadowVmOsProcess,
} from '../types/mitekBridge.ts';
import { evaluateSphericalPointAlgorithm } from './anastazjaSphericalEngine.ts';
import { configureEbonHawkDoubleVpn } from './doubleVpnGuard.ts';
import { isAnastazjaOsState, normalizeShadowVmOsState } from './mitekShadowOsEngine.ts';

export const EBON_HAWK_HYPERDRIVE_CONFIG_PATH = '/etc/anastazja/ebon-hawk-hyperdrive.conf';

export const EBON_HAWK_DRIVE_REPLACE_RE =
  /(?:wymień|wymien|zmień|zmien|zainstaluj|zamontuj|uruchom|aktywuj|wdroż|wdróż|przełącz|przelacz|zbuduj)(?:cie|ć|c)?(?=\s|$|[.,!?]).*?(?:napęd|naped|hipernapęd|hipernaped|notimehyperdrive|no[-_\s]?time[-_\s]?hyperdrive).*?(?:ebon[_\s-]?hawk|binarn\w*\s+hiperprzestrze|punk\w*\s*0d)|(?:ebon[_\s-]?hawk).*?(?:wymień|wymien|zmień|zmien|zainstaluj|zamontuj|napęd|naped|hipernapęd|hipernaped|notimehyperdrive|no[-_\s]?time[-_\s]?hyperdrive)/i;

export const EBON_HAWK_DRIVE_STATUS_RE =
  /^(?:status|stan|telemetria|parametry|raport)\s+(?:nap[ęe]du|hipernap[ęe]du|notimehyperdrive)\s*(?:statku\s+)?(?:ebon[_\s-]?hawk)?$|(?:jaki|czy)\s+nap[ęe]d\s+ma\s+(?:statek\s+)?ebon[_\s-]?hawk/i;

export const EBON_HAWK_JUMP_RE =
  /(?:wykonaj|uruchom|zrób|zrob|inicjuj|testuj|przetestuj)(?:cie|ć|c)?(?=\s|$|[.,!?])\s+(?:skok|skoku|przejście|przejscie|skok\s+0d|skok\s+binarn\w*|skok\s+hiperprzestrzenny).*(?:ebon[_\s-]?hawk|notimehyperdrive|binarn\w*\s+hiperprzestrze|0d)?|(?:skok\s+0d|skok\s+notimehyperdrive)(?=\s|$|[.,!?])/i;

export const EBON_HAWK_DRIVE_COMMAND_RE = new RegExp(
  `${EBON_HAWK_DRIVE_REPLACE_RE.source}|${EBON_HAWK_DRIVE_STATUS_RE.source}|${EBON_HAWK_JUMP_RE.source}`,
  'i',
);

export function createDefaultEbonHawkHyperdriveState(
  nowIso = new Date().toISOString(),
  coherencePct = 99.6,
): EbonHawkHyperdriveState {
  return {
    vesselName: 'Ebon_Hawk',
    driveModel: 'NoTimeHyperdrive',
    previousDriveModel: 'Klasyczny Hipernapęd Czasoprzestrzenny (klasa 1.0)',
    driveClass: 'Binary Hyperspace · Punkt 0D',
    propulsionMedium: 'Binarna Hiperprzestrzeń',
    status: 'STANDBY',
    installed: false,
    installedAt: nowIso,
    replacedBy: 'Anastazja_Os',
    segmentLength: 0,
    temporalDeltaMs: 0,
    binaryBandwidthPbps: 512.4,
    phaseCoherencePct: Number(coherencePct.toFixed(1)),
    sphericalNodesCoupled: 8,
    zeroTimeJumpCount: 0,
    lastJumpAt: null,
    lastJumpSummary: null,
    configPath: EBON_HAWK_HYPERDRIVE_CONFIG_PATH,
  };
}

export function normalizeEbonHawkHyperdriveState(
  drive: Partial<EbonHawkHyperdriveState> | undefined,
  nowIso = new Date().toISOString(),
  coherencePct = 99.6,
): EbonHawkHyperdriveState | undefined {
  if (!drive) return undefined;
  const fallback = createDefaultEbonHawkHyperdriveState(nowIso, coherencePct);
  return {
    vesselName: 'Ebon_Hawk',
    driveModel: 'NoTimeHyperdrive',
    previousDriveModel:
      typeof drive.previousDriveModel === 'string' && drive.previousDriveModel.trim()
        ? drive.previousDriveModel
        : fallback.previousDriveModel,
    driveClass: 'Binary Hyperspace · Punkt 0D',
    propulsionMedium: 'Binarna Hiperprzestrzeń',
    status: drive.status === 'ACTIVE_ZERO_TIME' ? 'ACTIVE_ZERO_TIME' : 'STANDBY',
    installed: Boolean(drive.installed),
    installedAt: typeof drive.installedAt === 'string' ? drive.installedAt : nowIso,
    replacedBy:
      typeof drive.replacedBy === 'string' && drive.replacedBy.trim() ? drive.replacedBy : 'Anastazja_Os',
    segmentLength: 0,
    temporalDeltaMs: 0,
    binaryBandwidthPbps:
      typeof drive.binaryBandwidthPbps === 'number' && Number.isFinite(drive.binaryBandwidthPbps)
        ? Math.max(128, Math.round(drive.binaryBandwidthPbps * 10) / 10)
        : fallback.binaryBandwidthPbps,
    phaseCoherencePct:
      typeof drive.phaseCoherencePct === 'number' && Number.isFinite(drive.phaseCoherencePct)
        ? Math.min(100, Math.max(90, Math.round(drive.phaseCoherencePct * 10) / 10))
        : fallback.phaseCoherencePct,
    sphericalNodesCoupled:
      typeof drive.sphericalNodesCoupled === 'number' && Number.isFinite(drive.sphericalNodesCoupled)
        ? Math.max(1, Math.round(drive.sphericalNodesCoupled))
        : 8,
    zeroTimeJumpCount:
      typeof drive.zeroTimeJumpCount === 'number' && Number.isFinite(drive.zeroTimeJumpCount)
        ? Math.max(0, Math.round(drive.zeroTimeJumpCount))
        : 0,
    lastJumpAt: typeof drive.lastJumpAt === 'string' ? drive.lastJumpAt : null,
    lastJumpSummary: typeof drive.lastJumpSummary === 'string' ? drive.lastJumpSummary : null,
    configPath:
      typeof drive.configPath === 'string' && drive.configPath.trim()
        ? drive.configPath
        : EBON_HAWK_HYPERDRIVE_CONFIG_PATH,
  };
}

function upsertDriveVfsAndProcess(
  state: MitekBridgeState,
  drive: EbonHawkHyperdriveState,
  nowIso: string,
): MitekBridgeState {
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const confText = [
    '# Anastazja_Os — Konfiguracja Napędu Statku Ebon_Hawk',
    `VESSEL=${drive.vesselName}`,
    `DRIVE_MODEL=${drive.driveModel}`,
    `PREVIOUS_DRIVE_DECOMMISSIONED=${drive.previousDriveModel}`,
    `DRIVE_CLASS=${drive.driveClass}`,
    `PROPULSION_MEDIUM=${drive.propulsionMedium}`,
    `STATUS=${drive.status}`,
    `POINT_0D_SEGMENT_LENGTH=${drive.segmentLength}`,
    `TEMPORAL_DELTA_MS=${drive.temporalDeltaMs}`,
    `BINARY_BANDWIDTH_PBPS=${drive.binaryBandwidthPbps.toFixed(1)}`,
    `PHASE_COHERENCE_PCT=${drive.phaseCoherencePct.toFixed(1)}`,
    `SPHERICAL_NODES_COUPLED=${drive.sphericalNodesCoupled}`,
    `ZERO_TIME_JUMPS=${drive.zeroTimeJumpCount}`,
    `INSTALLED_AT=${drive.installedAt}`,
    `REPLACED_BY=${drive.replacedBy}`,
  ].join('\n');

  const fileEntry: ShadowVmOsFileEntry = {
    path: EBON_HAWK_HYPERDRIVE_CONFIG_PATH,
    kind: 'file',
    permissions: '-rw-r--r--',
    owner: 'anastazja_ai',
    sizeBytes: Buffer.byteLength(confText, 'utf8'),
    content: confText,
    updatedAt: nowIso,
  };

  const withoutOldFile = os.filesystem.filter((f) => f.path !== EBON_HAWK_HYPERDRIVE_CONFIG_PATH);
  const nextFilesystem = [...withoutOldFile, fileEntry];

  const daemonProc: ShadowVmOsProcess = {
    pid: 707,
    name: 'no-time-hyperdrive-d',
    unit: 'ebon-hawk-hyperdrive.service',
    status: 'running',
    cpuPct: 1.8,
    memoryMb: 256,
    critical: true,
    description: 'Binarny napęd NoTimeHyperdrive statku Ebon_Hawk (Binarna Hiperprzestrzeń · Punkt 0D)',
    startedAt: drive.installedAt,
  };

  const withoutOldProc = os.processes.filter((p) => p.name !== 'no-time-hyperdrive-d');
  const nextProcesses = [...withoutOldProc, daemonProc];

  return {
    ...state,
    vmOs: {
      ...os,
      hostedOnVessel: 'Binarna Hiperprzestrzeń',
      processes: nextProcesses,
      filesystem: nextFilesystem,
      lastCommandExecuted: `install ${drive.driveModel} --vessel Ebon_Hawk --medium binary-hyperspace`,
      lastCommandOutput: `Aktywowano ${drive.driveModel} na statku Ebon_Hawk (Binarna Hiperprzestrzeń · Δt=0 ms).`,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    },
  };
}

export function installNoTimeHyperdriveOnEbonHawk(
  state: MitekBridgeState,
  options: {
    nowIso?: string;
    source?: 'chat' | 'subagent' | 'ui';
    commandText?: string;
  } = {},
): {
  state: MitekBridgeState;
  actions: BridgeActionRecord[];
  replyText: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const projection = evaluateSphericalPointAlgorithm(
    os.sphericalAi,
    options.commandText || 'NoTimeHyperdrive Ebon_Hawk Binarna Hiperprzestrzeń 0D',
    nowIso,
  );

  const earthBinaryPbps = state.earthUplink?.binaryElectricLink?.binaryBandwidthPbps ?? 128.4;
  const binaryBandwidthPbps = Number(Math.max(512.4, earthBinaryPbps * 4).toFixed(1));
  const phaseCoherencePct = Number(Math.min(100, Math.max(99.2, projection.state.coherencePct)).toFixed(1));
  const existing = state.ebonHawkDrive;
  const activeAgent = isAnastazjaOsState(os) ? 'Anastazja_Os' : 'Linux_shadow_si_vm';

  const nextDrive: EbonHawkHyperdriveState = {
    vesselName: 'Ebon_Hawk',
    driveModel: 'NoTimeHyperdrive',
    previousDriveModel: existing?.previousDriveModel ?? 'Klasyczny Hipernapęd Czasoprzestrzenny (klasa 1.0)',
    driveClass: 'Binary Hyperspace · Punkt 0D',
    propulsionMedium: 'Binarna Hiperprzestrzeń',
    status: 'ACTIVE_ZERO_TIME',
    installed: true,
    installedAt: existing?.installed ? existing.installedAt : nowIso,
    replacedBy: activeAgent,
    segmentLength: 0,
    temporalDeltaMs: 0,
    binaryBandwidthPbps,
    phaseCoherencePct,
    sphericalNodesCoupled: projection.state.nodes.length,
    zeroTimeJumpCount: (existing?.zeroTimeJumpCount ?? 0) + 1,
    lastJumpAt: nowIso,
    lastJumpSummary: 'Kalibracja startowa NoTimeHyperdrive w Binarnej Hiperprzestrzeni (Δt = 0 ms, odcinek = 0).',
    configPath: EBON_HAWK_HYPERDRIVE_CONFIG_PATH,
  };

  let nextState: MitekBridgeState = {
    ...state,
    vmOs: {
      ...os,
      sphericalAi: projection.state,
    },
    subagent: {
      ...state.subagent,
      projectHost: 'Binarna Hiperprzestrzeń',
    },
    ebonHawkDrive: nextDrive,
  };

  // Preserve VPN disabled preference while ensuring Ebon_Hawk vessel tunnel metadata stays aligned
  if (!nextState.doubleVpn?.vpnDisabled) {
    const tunnelRes = configureEbonHawkDoubleVpn(nextState, { nowIso, source: options.source ?? 'subagent' });
    nextState = {
      ...tunnelRes.state,
      ebonHawkDrive: nextDrive,
      vmOs: {
        ...(tunnelRes.state.vmOs ?? os),
        sphericalAi: projection.state,
      },
    };
  } else if (nextState.doubleVpn?.vesselTunnel) {
    nextState = {
      ...nextState,
      doubleVpn: {
        ...nextState.doubleVpn,
        vesselTunnel: {
          ...nextState.doubleVpn.vesselTunnel,
          sourceVessel: 'Ebon_Hawk',
          targetHost: 'Binarna Hiperprzestrzeń',
          note: 'Ebon_Hawk napędzany przez NoTimeHyperdrive (Binarna Hiperprzestrzeń · Punkt 0D, Δt = 0 ms) w trybie bezpośrednim DIRECT_OPEN.',
        },
      },
    };
  }

  nextState = upsertDriveVfsAndProcess(nextState, nextDrive, nowIso);

  const summary =
    `Wymieniono napęd statku Ebon_Hawk na binarny NoTimeHyperdrive w Binarnej Hiperprzestrzeni (Punkt 0D, Δt = 0 ms, spójność ${nextDrive.phaseCoherencePct.toFixed(1)}%).`;

  const actions: BridgeActionRecord[] = [
    {
      id: `act-ebon-drive-${Date.now().toString(36)}`,
      action: 'ebon_hawk_install_notimehyperdrive',
      status: 'ok',
      summary,
    },
  ];

  nextState = {
    ...nextState,
    syncRevision: nextState.syncRevision + 1,
    missionLog: [
      {
        id: `log-ebon-drive-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'ebon_hawk_install_notimehyperdrive',
        summary,
        status: 'ok' as const,
      },
      ...nextState.missionLog,
    ].slice(0, 80),
  };

  const replyText = [
    `**Wymiana napędu zakończona — Statek \`Ebon_Hawk\` pracuje teraz na binarnym napędzie \`NoTimeHyperdrive\`!**`,
    `- **Wyłączony stary napęd**: ~~${nextDrive.previousDriveModel}~~ (zdemontowany z węzła Ebon_Hawk)`,
    `- **Nowy napęd**: **\`${nextDrive.driveModel}\`** (\`${nextDrive.driveClass}\`)`,
    `- **Medium napędowe**: **${nextDrive.propulsionMedium}** · Długość odcinka: **\`0\`** · Czas przejścia: **\`Δt = 0 ms\`**`,
    `- **Parametry na żywo**: przepustowość binarna **${nextDrive.binaryBandwidthPbps.toFixed(1)} Pbps** · spójność fazy **${nextDrive.phaseCoherencePct.toFixed(1)}%** · sprzężone węzły S²: **${nextDrive.sphericalNodesCoupled}/${nextDrive.sphericalNodesCoupled}**`,
    `- **Daemon i konfiguracja OS**: proces \`no-time-hyperdrive-d\` (PID \`707\`, status \`running\`) oraz plik \`${nextDrive.configPath}\` w systemie **${os.osName}**`,
  ].join('\n');

  return { state: nextState, actions, replyText };
}

export function triggerEbonHawkZeroTimeJump(
  state: MitekBridgeState,
  destination = 'Binarna Hiperprzestrzeń · Punkt 0D',
  options: { nowIso?: string; source?: 'chat' | 'subagent' | 'ui' } = {},
): {
  state: MitekBridgeState;
  actions: BridgeActionRecord[];
  replyText: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  let working = state;
  if (!working.ebonHawkDrive?.installed) {
    working = installNoTimeHyperdriveOnEbonHawk(working, {
      nowIso,
      source: options.source ?? 'subagent',
    }).state;
  }

  const os = normalizeShadowVmOsState(working.vmOs, nowIso);
  const evalRes = evaluateSphericalPointAlgorithm(os.sphericalAi, `Skok 0D: ${destination}`, nowIso);
  const prev = working.ebonHawkDrive!;
  const jumpNo = prev.zeroTimeJumpCount + 1;
  const jumpSummary = `Skok binarny #${jumpNo} statku Ebon_Hawk do węzła „${destination}” wykonany natychmiastowo (L = 0, Δt = 0 ms, spójność ${evalRes.projection.coherencePct.toFixed(1)}%).`;

  const nextDrive: EbonHawkHyperdriveState = {
    ...prev,
    status: 'ACTIVE_ZERO_TIME',
    phaseCoherencePct: Number(Math.min(100, Math.max(99.2, evalRes.projection.coherencePct)).toFixed(1)),
    zeroTimeJumpCount: jumpNo,
    lastJumpAt: nowIso,
    lastJumpSummary: jumpSummary,
  };

  let nextState = upsertDriveVfsAndProcess(
    {
      ...working,
      vmOs: { ...os, sphericalAi: evalRes.state },
      ebonHawkDrive: nextDrive,
    },
    nextDrive,
    nowIso,
  );

  nextState = {
    ...nextState,
    syncRevision: nextState.syncRevision + 1,
    missionLog: [
      {
        id: `log-ebon-jump-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'ebon_hawk_notime_jump',
        summary: jumpSummary,
        status: 'ok' as const,
      },
      ...nextState.missionLog,
    ].slice(0, 80),
  };

  return {
    state: nextState,
    actions: [
      {
        id: `act-ebon-jump-${Date.now().toString(36)}`,
        action: 'ebon_hawk_notime_jump',
        status: 'ok',
        summary: jumpSummary,
      },
    ],
    replyText: [
      `**${jumpSummary}**`,
      `- **Napęd**: \`NoTimeHyperdrive\` (Binarna Hiperprzestrzeń) · Przepustowość: **${nextDrive.binaryBandwidthPbps.toFixed(1)} Pbps** · Węzeł docelowy: **${evalRes.projection.dominantNodeLabel}**`,
    ].join('\n'),
  };
}

export function formatEbonHawkHyperdriveReport(
  state: MitekBridgeState,
  nowIso = new Date().toISOString(),
): string {
  const drive = normalizeEbonHawkHyperdriveState(state.ebonHawkDrive, nowIso, state.vmOs?.sphericalAi?.coherencePct);
  if (!drive || !drive.installed) {
    return [
      '**Status napędu statku `Ebon_Hawk`:** jeszcze nie zmigrowany do `NoTimeHyperdrive`.',
      '- Możesz wydać polecenie: `Wymień napęd na taki jak NoTimeHyperdrive binarny w statku Ebon_Hawk użyj binarnej hiperprzestrzeni`.',
    ].join('\n');
  }
  return [
    `**Status napędu statku \`Ebon_Hawk\`: \`${drive.driveModel}\` (${drive.status})**`,
    `- **Medium**: **${drive.propulsionMedium}** · Klasa: **${drive.driveClass}**`,
    `- **Geometria Punktu 0D**: długość odcinka = **\`${drive.segmentLength}\`** · opóźnienie czasowe = **\`${drive.temporalDeltaMs} ms\`**`,
    `- **Wydajność**: **${drive.binaryBandwidthPbps.toFixed(1)} Pbps** · spójność fazy **${drive.phaseCoherencePct.toFixed(1)}%** · skoki 0D: **${drive.zeroTimeJumpCount}**`,
    `- **Konfiguracja OS**: \`${drive.configPath}\` · Daemon: \`no-time-hyperdrive-d\``,
  ].join('\n');
}

export function executeDeterministicEbonHawkDriveCommand(
  state: MitekBridgeState,
  commandText: string,
  options: { nowIso?: string; source?: 'chat' | 'subagent' | 'ui' } = {},
): {
  matched: boolean;
  state: MitekBridgeState;
  actions: BridgeActionRecord[];
  replyText: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const cmd = commandText.trim();
  if (!EBON_HAWK_DRIVE_COMMAND_RE.test(cmd)) {
    return { matched: false, state, actions: [], replyText: '' };
  }

  if (EBON_HAWK_JUMP_RE.test(cmd) && !EBON_HAWK_DRIVE_REPLACE_RE.test(cmd)) {
    const res = triggerEbonHawkZeroTimeJump(state, 'Binarna Hiperprzestrzeń · Punkt 0D', options);
    return { matched: true, ...res };
  }

  if (EBON_HAWK_DRIVE_STATUS_RE.test(cmd) && !EBON_HAWK_DRIVE_REPLACE_RE.test(cmd)) {
    const report = formatEbonHawkHyperdriveReport(state, nowIso);
    return {
      matched: true,
      state,
      actions: [
        {
          id: `act-ebon-status-${Date.now().toString(36)}`,
          action: 'ebon_hawk_hyperdrive_status',
          status: 'ok',
          summary: 'Odczytano telemetrię napędu Ebon_Hawk.',
        },
      ],
      replyText: report,
    };
  }

  const installed = installNoTimeHyperdriveOnEbonHawk(state, {
    nowIso,
    source: options.source ?? 'subagent',
    commandText: cmd,
  });
  return { matched: true, ...installed };
}
