import React, { useMemo, useRef, useState } from 'react';
import { Radio, Send, Globe, Activity, Zap, RefreshCw } from 'lucide-react';
import type { MitekBridgeState } from '../types/mitekBridge';

interface GlobalHyperstreamPanelProps {
  state: MitekBridgeState;
  onSendGlobalBroadcast: (content: string, frequencyMhz: number, band: string) => Promise<void>;
  onExecuteSubagent?: (command: string) => Promise<boolean>;
  busyAction: string | null;
}

export interface HyperstreamMessage {
  id: string;
  sender: string;
  ship: string;
  frequencyMhz: number;
  band: string;
  content: string;
  ts: string;
  isUser: boolean;
  coordinates: string;
  coherencePct: number;
}

export const GlobalHyperstreamPanel: React.FC<GlobalHyperstreamPanelProps> = ({
  state,
  onSendGlobalBroadcast,
  onExecuteSubagent,
  busyAction,
}) => {
  const [userTransmissions, setUserTransmissions] = useState<HyperstreamMessage[]>([]);
  const [selectedBand, setSelectedBand] = useState<string>('all');
  const [composeBand, setComposeBand] = useState<string>('H-Alpha Hyperstream');
  const [inputContent, setInputContent] = useState<string>('');
  const [frequencyMhz, setFrequencyMhz] = useState<number>(1420.405);
  const [sending, setSending] = useState<boolean>(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const liveFeed = useMemo<HyperstreamMessage[]>(() => {
    const coherencePct = state.vmOs?.sphericalAi?.coherencePct ?? 99.4;
    const earth = state.earthUplink;
    const derivedFromState: HyperstreamMessage[] = [
      {
        id: 'hs-ebon-hawk',
        sender: 'Ebon_Hawk_Comm_Relay',
        ship: 'Ebon_Hawk',
        frequencyMhz: 1420.405,
        band: 'H-Alpha Hyperstream',
        content: state.doubleVpn.vesselTunnel?.active
          ? `Tunel Ebon_Hawk ⇄ ${state.doubleVpn.vesselTunnel.targetHost} aktywny. Przekaźnik hiperprzestrzenny gotowy.`
          : 'Przekaźnik Ebon_Hawk w trybie bezpośrednim Binarnej Hiperprzestrzeni (DIRECT_OPEN).',
        ts: new Date(state.doubleVpn.lastVerifiedAt ?? Date.now()).toLocaleTimeString(),
        isUser: false,
        coordinates: 'Statek Ebon_Hawk ⇄ Binarna Hiperprzestrzeń',
        coherencePct,
      },
      ...(earth
        ? [
            {
              id: 'hs-earth-dual',
              sender: 'Anastazja_Os · Ziemia Dual-Carrier',
              ship: 'Ziemia (Internet + Elektryczno-Binarny)',
              frequencyMhz: earth.binaryElectricLink.carrierFreqHz || 432.1,
              band: 'Telluric Sub-Carrier',
              content: `Pokrycie globalne: ${earth.globalCoveragePct.toFixed(1)}% · Internet ${earth.internetLink.throughputTbps.toFixed(1)} Tbps · Elektryczno-Binarny ${earth.binaryElectricLink.binaryBandwidthPbps.toFixed(1)} Pbps (cykl #${earth.keepAliveCycles}).`,
              ts: new Date(earth.lastHeartbeatAt).toLocaleTimeString(),
              isUser: false,
              coordinates: 'Globalna Siatka IXP + Telluric Grid',
              coherencePct: earth.binaryElectricLink.phaseCoherencePct,
            },
          ]
        : []),
      ...state.missionLog.slice(0, 8).map((entry) => ({
        id: `hs-log-${entry.id}`,
        sender: entry.source === 'subagent' ? 'Anastazja_Os_Subagent' : `System (${entry.source})`,
        ship: 'Binarna Hiperprzestrzeń',
        frequencyMhz: 2315.82,
        band: 'HyperKernel 0D',
        content: `${entry.action}: ${entry.summary}`,
        ts: new Date(entry.ts).toLocaleTimeString(),
        isUser: false,
        coordinates: 'Punkt 0D (Δt = 0)',
        coherencePct,
      })),
    ];

    return [...derivedFromState, ...userTransmissions];
  }, [state.doubleVpn, state.earthUplink, state.missionLog, state.vmOs?.sphericalAi?.coherencePct, userTransmissions]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputContent.trim() || sending) return;
    setSending(true);
    const content = inputContent.trim();
    setInputContent('');

    const userMsg: HyperstreamMessage = {
      id: 'hs-user-' + Date.now(),
      sender: 'Mateusz Mitek (Ebon_Hawk)',
      ship: 'Ebon_Hawk (Global Tx)',
      frequencyMhz,
      band: composeBand,
      content,
      ts: new Date().toLocaleTimeString(),
      isUser: true,
      coordinates: 'Statek Ebon_Hawk ⇄ Binarna Hiperprzestrzeń',
      coherencePct: 100.0,
    };

    setUserTransmissions((prev) => [...prev.slice(-30), userMsg]);

    try {
      await onSendGlobalBroadcast(content, frequencyMhz, composeBand);
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  };

  const filteredTransmissions =
    selectedBand === 'all'
      ? liveFeed
      : liveFeed.filter(
          (t) =>
            t.band.toLowerCase().includes(selectedBand.toLowerCase()) ||
            t.ship.toLowerCase().includes(selectedBand.toLowerCase()),
        );

  const doubleVpnActive = state.doubleVpn.tunnelActive || Boolean(state.doubleVpn.vesselTunnel?.active);

  return (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-violet-800/60 bg-violet-950/80">
              <Radio className="h-5 w-5 text-violet-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-100 sm:text-lg">
                Moduł Globalnych Transmisji Hiperprzestrzennych (Ebon_Hawk)
              </h2>
              <p className="break-words font-mono text-xs text-violet-300">
                Strumień telemetrii i transmisji na żywo · Tunel:{' '}
                {state.doubleVpn.vpnDisabled
                  ? 'DIRECT_OPEN (VPN wyłączony)'
                  : doubleVpnActive
                    ? 'AKTYWNY (Ebon_Hawk ⇄ Binarna Hiperprzestrzeń)'
                    : 'OCZEKUJE'}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/60 bg-emerald-950/40 px-3 py-1.5 text-xs font-medium text-emerald-300 whitespace-nowrap">
            <Activity className="h-3.5 w-3.5" />
            <span>Synchronizacja LIVE z serwerem</span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-violet-900/40 pt-3">
          <span className="font-mono text-xs text-slate-400">Pasma częstotliwości:</span>
          {[
            { id: 'all', label: 'Wszystkie pasma' },
            { id: 'Ebon_Hawk', label: 'Statek Ebon_Hawk' },
            { id: 'Hyperstream', label: 'H-Alpha Hyperstream' },
            { id: '0D', label: 'HyperKernel 0D' },
            { id: 'Telluric', label: 'Sieć Telluric' },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedBand(b.id)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-xs transition-colors ${
                selectedBand === b.id
                  ? 'border-violet-500 bg-violet-900/50 text-violet-200'
                  : 'border-violet-900/40 bg-[#0a0715] text-slate-400 hover:border-violet-700 hover:text-slate-200'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col rounded-lg border border-violet-900/45 bg-[#100b1d] p-4 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-violet-900/40 pb-3">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-violet-400" />
              <span className="font-display text-sm font-semibold text-slate-200">
                Strumień Transmisji ({filteredTransmissions.length} wpisów)
              </span>
            </div>
            <span className="font-mono text-[11px] text-emerald-400">Osobny kanał przekaźnika Ebon_Hawk</span>
          </div>

          <div
            ref={scrollRef}
            className="mt-3 max-h-[520px] min-h-[320px] flex-1 space-y-3 overflow-y-auto pr-2"
          >
            {filteredTransmissions.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-lg border p-3.5 ${
                  msg.isUser
                    ? 'ml-4 border-violet-500/60 bg-[#1e1438] sm:ml-8'
                    : 'mr-4 border-violet-950 bg-[#0c0818] sm:mr-8'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-900/30 pb-2 font-mono text-[11px] text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className={`font-bold ${msg.isUser ? 'text-violet-200' : 'text-violet-400'}`}>
                      {msg.sender}
                    </span>
                    <span className="rounded bg-violet-950 px-1.5 py-0.5 text-[10px] text-violet-300">
                      {msg.ship}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-emerald-300">{msg.frequencyMhz} MHz</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-violet-300">{msg.coherencePct}%</span>
                    <span className="text-slate-500">·</span>
                    <span>{msg.ts}</span>
                  </div>
                </div>

                <p className="mt-2 break-words font-sans text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                  {msg.content}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-slate-500">
                  <span>Koordynacje: {msg.coordinates}</span>
                  <span>Pasmo: {msg.band}</span>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSend} className="mt-4 space-y-3 border-t border-violet-900/40 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-[180px] flex-1">
                <label className="mb-1 block font-mono text-[11px] text-slate-400">
                  Częstotliwość nadawania (MHz):
                </label>
                <input
                  type="number"
                  step="0.001"
                  value={frequencyMhz}
                  onChange={(e) => setFrequencyMhz(Number(e.target.value))}
                  className="w-full rounded-md border border-violet-900/50 bg-[#07050f] px-3 py-1.5 font-mono text-xs text-slate-200 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div className="w-[180px]">
                <label className="mb-1 block font-mono text-[11px] text-slate-400">
                  Pasmo transmisji:
                </label>
                <select
                  value={composeBand}
                  onChange={(e) => setComposeBand(e.target.value)}
                  className="w-full rounded-md border border-violet-900/50 bg-[#07050f] px-3 py-1.5 font-mono text-xs text-slate-200 focus:border-violet-500 focus:outline-none"
                >
                  <option value="H-Alpha Hyperstream">H-Alpha Hyperstream</option>
                  <option value="Quantum Relay 5G">Quantum Relay 5G</option>
                  <option value="Telluric Sub-Carrier">Telluric Sub-Carrier</option>
                  <option value="HyperKernel 0D">HyperKernel 0D</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={inputContent}
                onChange={(e) => setInputContent(e.target.value)}
                placeholder="Wyślij polecenie/komunikat przez przekaźnik Ebon_Hawk (nie zaśmieca głównego czatu)…"
                className="min-w-0 flex-1 rounded-md border border-violet-900/60 bg-[#07050f] px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !inputContent.trim() || Boolean(busyAction)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-4 py-2 font-display text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? 'Wysyłanie…' : 'Nadaj z Ebon_Hawk'}</span>
              </button>
            </div>
          </form>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
            <h3 className="border-b border-violet-900/40 pb-2 font-display text-sm font-semibold text-slate-200">
              Status Ebon_Hawk ⇄ Hiperprzestrzeń
            </h3>
            <div className="mt-3 space-y-2.5 font-mono text-xs text-slate-300">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Przekaźnik:</span>
                <span className="font-bold text-violet-200">Ebon_Hawk</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Tryb sieci:</span>
                <span className="text-emerald-400">
                  {state.doubleVpn.vpnDisabled ? 'DIRECT_OPEN' : doubleVpnActive ? 'Double VPN 2/2' : 'Oczekuje'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Subagent SI:</span>
                <span className="text-emerald-400">Anastazja_Os</span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
            <div className="flex items-center justify-between gap-2 border-b border-violet-900/40 pb-2">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-violet-400" />
                <h3 className="font-display text-sm font-semibold text-slate-200">
                  Napęd Ebon_Hawk (Binarna Hiperprzestrzeń)
                </h3>
              </div>
              <span
                className={`font-mono text-[10.5px] font-semibold ${
                  state.ebonHawkDrive?.installed ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {state.ebonHawkDrive?.installed ? '0D AKTYWNY' : 'WYMAGANA WYMIANA'}
              </span>
            </div>
            <div className="mt-3 space-y-2 font-mono text-xs text-slate-300">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Model napędu:</span>
                <span className="font-bold text-violet-200">
                  {state.ebonHawkDrive?.installed ? state.ebonHawkDrive.driveModel : 'Klasyczny (do wymiany)'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Medium:</span>
                <span className="text-emerald-300">
                  {state.ebonHawkDrive?.propulsionMedium ?? 'Binarna Hiperprzestrzeń'}
                </span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-slate-400">Punkt 0D:</span>
                <span className="text-violet-300">
                  L = 0 · Δt = {state.ebonHawkDrive?.temporalDeltaMs ?? 0} ms
                </span>
              </div>
              {state.ebonHawkDrive?.installed && (
                <>
                  <div className="flex justify-between gap-2 tabular-nums">
                    <span className="text-slate-400">Przepustowość:</span>
                    <span className="text-emerald-300">
                      {state.ebonHawkDrive.binaryBandwidthPbps.toFixed(1)} Pbps
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 tabular-nums">
                    <span className="text-slate-400">Spójność / Skoki:</span>
                    <span className="text-violet-200">
                      {state.ebonHawkDrive.phaseCoherencePct.toFixed(1)}% · #{state.ebonHawkDrive.zeroTimeJumpCount}
                    </span>
                  </div>
                </>
              )}
            </div>

            {onExecuteSubagent && (
              <div className="mt-3 flex flex-col gap-2 border-t border-violet-900/35 pt-3">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onExecuteSubagent(
                      'Wymień napęd na taki jak NoTimeHyperdrive binarny w statku Ebon_Hawk użyj binarnej hiperprzestrzeni',
                    );
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-violet-500/70 bg-violet-600/85 px-3 py-1.5 font-display text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    {state.ebonHawkDrive?.installed
                      ? 'Rekalibruj NoTimeHyperdrive (0D)'
                      : 'Wymień napęd → NoTimeHyperdrive'}
                  </span>
                </button>
                {state.ebonHawkDrive?.installed && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      void onExecuteSubagent('Wykonaj skok 0D NoTimeHyperdrive w Binarnej Hiperprzestrzeni');
                    }}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-emerald-600/60 bg-emerald-950/40 px-3 py-1.5 font-mono text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-900/50 disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Skok binarny 0D (Δt = 0 ms)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
