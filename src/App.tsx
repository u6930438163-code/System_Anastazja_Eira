import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, LogOut } from 'lucide-react';
import { useAnastazjaBridge } from './hooks/useAnastazjaBridge';
import { AnastazjaChatPanel } from './components/AnastazjaChatPanel';
import { DoubleVpnPanel } from './components/DoubleVpnPanel';
import { EarthNetworkPanel } from './components/EarthNetworkPanel';
import { MissionLogPanel } from './components/MissionLogPanel';
import { AnastazjaOsPanel } from './components/AnastazjaOsPanel';
import { SolarDefensePanel } from './components/SolarDefensePanel';
import { GlobalHyperstreamPanel } from './components/GlobalHyperstreamPanel';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { createInitialShadowVmOsState } from './core/mitekShadowOsEngine';

type NavTab = 'os' | 'chat' | 'earth' | 'solar' | 'vpn' | 'logs' | 'hyperstream';

const NAV_TABS: { id: NavTab; label: string }[] = [
  { id: 'os', label: 'Anastazja_Os' },
  { id: 'chat', label: 'Czat' },
  { id: 'earth', label: 'Ziemia' },
  { id: 'solar', label: 'Flota · Stacje · Solar' },
  { id: 'vpn', label: 'Sieć i Bezpieczeństwo' },
  { id: 'logs', label: 'Dziennik Systemowy' },
  { id: 'hyperstream', label: 'Transmisje Ebon_Hawk' },
];

export default function App({ onLogout }: { onLogout: () => void }) {
  const [activeTab, setActiveTab] = useState<NavTab>('os');
  const {
    state,
    loading,
    busyAction,
    sendingChat,
    errorMessage,
    securityAudit,
    subagentProjectSnapshot,
    lastOsOutput,
    clearError,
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
    rotateSecurityKeys,
    runOsCommand,
    manageOsProcess,
    mutateOsVfs,
    purgeLegacyProject,
    configureOsResources,
    rebalanceOsResources,
    configureOsDisplay,
    projectInSphere,
  } = useAnastazjaBridge();

  const fallbackVmOs = useMemo(() => createInitialShadowVmOsState(), []);
  const dispWidth = state?.vmOs?.display?.width;
  const dispHeight = state?.vmOs?.display?.height;
  const dispHz = state?.vmOs?.display?.refreshRateHz;
  const dispFps = state?.vmOs?.display?.targetFps;

  useEffect(() => {
    if (!dispWidth || !dispHeight || !dispHz || !dispFps || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.setProperty('--m1-target-hz', String(dispHz));
    root.style.setProperty('--m1-target-fps', String(dispFps));
    root.dataset.displayMode = `${dispWidth}x${dispHeight}@${dispHz}hz`;
  }, [dispWidth, dispHeight, dispHz, dispFps]);

  if (loading || !state) {
    return (
      <main className="m1-hyperspace-canvas flex min-h-screen items-center justify-center p-6 text-slate-200">
        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] px-5 py-3.5 text-sm text-violet-200">
          Ładowanie systemu Anastazja_Os w Binarnej Hiperprzestrzeni…
        </div>
      </main>
    );
  }

  const netStateLabel = state.localLockdown.active
    ? 'Air-Gap (Odcięty)'
    : state.doubleVpn.vesselTunnel?.active
      ? `Double VPN · ${state.doubleVpn.vesselTunnel.sourceVessel} ⇄ ${state.doubleVpn.vesselTunnel.targetHost} (2/2)`
      : state.doubleVpn.vpnDisabled
        ? 'Bezpośredni (VPN wyłączony)'
        : state.doubleVpn.tunnelActive
          ? 'Double VPN (2/2 aktywny)'
          : 'Oczekuje na tunel';

  const hostLabel =
    state.subagent.projectHost && !/mitek_1/i.test(state.subagent.projectHost)
      ? state.subagent.projectHost
      : 'Binarna Hiperprzestrzeń';
  const coherencePct = state.vmOs?.sphericalAi?.coherencePct ?? 99.4;
  const subagentConnected = state.subagent.status === 'CONNECTED_AND_ACTIVE';
  const earthCoverage = state.earthUplink?.globalCoveragePct ?? 100;
  const evolutionActive = state.vmOs?.evolution?.enabled === true;
  const evolutionGen = state.vmOs?.evolution?.generation ?? 0;
  const fleetUnits = state.solarDefense.units;
  const shipsCount = fleetUnits.filter((u) => !u.category || u.category === 'ship').length;
  const stationsCount = fleetUnits.filter((u) => u.category === 'station').length;
  const outpostsCount = fleetUnits.filter((u) => u.category === 'outpost').length;
  const sshConnectedCount = fleetUnits.filter((u) => u.ssh?.status === 'connected').length;
  const mcpConnectedCount = fleetUnits.filter((u) => u.mcp?.status === 'connected').length;

  return (
    <div className="m1-hyperspace-canvas flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-[#07050f] text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="shrink-0 border-b border-violet-900/45 bg-[#0a0715]">
        <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5 shrink-0 text-violet-400"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <ellipse cx="12" cy="12" rx="9.5" ry="3.8" fill="none" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.1" />
              <ellipse cx="12" cy="12" rx="3.8" ry="9.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.1" />
              <circle cx="12" cy="12" r="2.2" fill="#f5d0fe" />
            </svg>
            <span className="font-display text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 sm:text-base">
              Anastazja_Os
            </span>
          </div>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav aria-label="Główna nawigacja" className="flex items-center gap-1 overflow-x-auto sm:gap-2">
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[40px] cursor-pointer rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 sm:text-sm ${
                    active
                      ? 'bg-[#17112a] text-violet-200 border border-violet-600/60'
                      : 'text-slate-400 hover:text-violet-100 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              void projectInSphere('Impuls synchronizacji sfery S² + punkt 0D (Δt = 0)');
            }}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0 transition-colors duration-150 sm:text-sm disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Impuls Sfery 0D</span>
          </button>
          <button type="button" onClick={onLogout} aria-label="Wyloguj" title="Wyloguj"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-violet-900/60 text-violet-200 hover:bg-violet-900/40 focus-visible:outline-violet-400">
            <LogOut aria-hidden="true" className="h-4 w-4" />
          </button>
          </div>
        </div>
      </header>

      {/* Precision Telemetry Metadata Strip (Unboxed Typography Only) */}
      <div className="shrink-0 border-b border-violet-900/35 bg-[#0a0715]/80 px-4 py-1.5 sm:px-6">
        <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-slate-400 tabular-nums">
          <span className="text-violet-300">Anastazja_Os · Konto SI: anastazja_ai</span>
          <span aria-hidden="true">·</span>
          <span>Sfera S² ({coherencePct.toFixed(1)}%) + Punkt 0D (d=0, Δt=0)</span>
          {evolutionActive && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">Ewolucja SI: Gen #{evolutionGen}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>Ziemia: {earthCoverage.toFixed(1)}% (Internet + Elektryczno-Binarny)</span>
          {state.ebonHawkDrive?.installed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">
                Ebon_Hawk: {state.ebonHawkDrive.driveModel} (0D · Δt=0 ms)
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            Flota: {shipsCount} statków · {stationsCount} stacji · {outpostsCount} placówek (SSH {sshConnectedCount}/{fleetUnits.length} · MCP {mcpConnectedCount}/{fleetUnits.length})
          </span>
          <span aria-hidden="true">·</span>
          <span>Subagent: {subagentConnected ? 'PODŁĄCZONY' : state.localLockdown.active ? 'AIR-GAP' : 'WYMAGA POŁĄCZENIA'} ({hostLabel})</span>
          <span aria-hidden="true">·</span>
          <span>Sieć: {netStateLabel}</span>
        </div>
      </div>

      {/* Error Banner (if any) */}
      {errorMessage && (
        <div
          role="alert"
          className="mx-auto mt-3 flex w-full max-w-[1920px] items-center justify-between gap-3 px-4 sm:px-6"
        >
          <div className="flex w-full items-center justify-between gap-3 rounded-md border border-red-800/80 bg-red-950/40 px-3.5 py-2 text-xs text-red-200">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearError}
              className="cursor-pointer font-medium text-red-300 hover:text-red-100 whitespace-nowrap"
            >
              Zamknij
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="mx-auto w-full min-w-0 min-h-0 max-w-[1920px] flex-1 p-4 sm:p-5">
        <AppErrorBoundary resetKey={activeTab}>
        {activeTab === 'os' && (
          <div className="min-w-0">
            <AnastazjaOsPanel
              vmOs={state.vmOs ?? fallbackVmOs}
              subagent={state.subagent}
              ebonHawkDrive={state.ebonHawkDrive}
              projectSnapshot={subagentProjectSnapshot}
              doubleVpnActive={state.doubleVpn.tunnelActive}
              vpnDisabled={state.doubleVpn.vpnDisabled === true}
              airGapActive={state.localLockdown.active}
              securityAudit={securityAudit}
              lastOsOutput={lastOsOutput}
              busyAction={busyAction}
              onRunOsCommand={runOsCommand}
              onConnectSubagent={connectAnastazjaSubagent}
              onExecuteSubagent={executeSubagentCommand}
              onToggleAutonomy={setSubagentAutonomy}
              onRunAutonomyCycle={runAutonomyCycle}
              onEvolutionAction={runEvolutionAction}
              onProjectInSphere={projectInSphere}
              onManageProcess={manageOsProcess}
              onMutateVfs={mutateOsVfs}
              onRotateKeys={rotateSecurityKeys}
              onPurgeLegacyProject={purgeLegacyProject}
              onRefreshAudit={refreshSecurityAudit}
              onConfigureResources={configureOsResources}
              onRebalanceResources={rebalanceOsResources}
              onConfigureDisplay={configureOsDisplay}
            />
          </div>
        )}

        {activeTab === 'chat' && (
          <div className="min-w-0">
            <AnastazjaChatPanel
              messages={state.chatMessages}
              activeChannel={state.activeChatChannel === 'all' ? 'all' : state.activeChatChannel === 'eira' ? 'eira' : 'linux_shadow_si_vm'}
              vmOs={state.vmOs}
              subagent={state.subagent}
              earthUplink={state.earthUplink}
              sending={sendingChat}
              busyAction={busyAction}
              airGapActive={state.localLockdown.active}
              onDisableAirGap={() => {
                void setAirGap(false);
              }}
              onSelectChannel={(channel) => {
                void updateChatConfig({ channel });
              }}
              onSend={(text, chatMode, files, channel) =>
                sendChatMessage(
                  text,
                  channel ?? (state.activeChatChannel === 'all' ? 'all' : state.activeChatChannel === 'eira' ? 'eira' : 'linux_shadow_si_vm'),
                  'builtin',
                  chatMode,
                  files,
                )
              }
              onClear={() => {
                void clearChat();
              }}
              onTogglePin={togglePinChatMessage}
              onAiAccountAction={runAiAccountAction}
              onProjectInSphere={projectInSphere}
              onPulseEarth={pulseEarthKeepAlive}
              onNavigateTab={setActiveTab}
            />
          </div>
        )}

        {activeTab === 'earth' && (
          <div>
            <EarthNetworkPanel
              earthUplink={state.earthUplink}
              busyAction={busyAction}
              onConnectAll={connectEarthAll}
              onPulseKeepAlive={pulseEarthKeepAlive}
              onConfigureEarth={configureEarth}
            />
          </div>
        )}

        {activeTab === 'solar' && (
          <div>
            <SolarDefensePanel
              solarDefense={state.solarDefense}
              busyAction={busyAction}
              onConfigurePlan={(patch) => {
                void configureSolarDefense(patch);
              }}
              onAddUnits={(count, options) => {
                void addSolarUnits(count, options);
              }}
              onSyncSshMcp={() => {
                void syncSolarSshMcp();
              }}
              onUpdateUnitStatus={(unitId, status) => {
                void updateSolarUnitStatus(unitId, status);
              }}
              onTransferUnit={(unitId, recipient) => {
                void transferSolarUnit(unitId, recipient);
              }}
              onRecallUnit={(unitId) => {
                void recallSolarUnit(unitId);
              }}
              onRunPatrol={() => {
                void runSolarPatrol();
              }}
              onSimulateIntercept={() => {
                void simulateSolarIntercept();
              }}
            />
          </div>
        )}

        {activeTab === 'vpn' && (
          <div>
            <DoubleVpnPanel
              state={state}
              busyAction={busyAction}
              onPatchDoubleVpn={(patch) => {
                void patchDoubleVpn(patch);
              }}
              onConfigureEbonHawkVpn={() => {
                void configureEbonHawkVpn();
              }}
              onSetAirGap={(active) => {
                void setAirGap(active);
              }}
            />
          </div>
        )}

        {activeTab === 'logs' && (
          <div>
            <MissionLogPanel entries={state.missionLog} />
          </div>
        )}

        {activeTab === 'hyperstream' && (
          <div className="min-w-0">
            <GlobalHyperstreamPanel
              state={state}
              busyAction={busyAction}
              onExecuteSubagent={executeSubagentCommand}
              onSendGlobalBroadcast={async (content, freq, band) => {
                await executeSubagentCommand(`[Ebon_Hawk Broadcast @ ${freq}MHz · ${band}] ${content}`);
              }}
            />
          </div>
        )}
        </AppErrorBoundary>
      </main>
    </div>
  );
}
