import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialMitekBridgeState } from './mitekBridgeEngine.ts';
import { activateAnastazjaMaxAdminAndAutonomy } from './mitekShadowOsEngine.ts';
import { disableVpnCompletely } from './doubleVpnGuard.ts';
import { processBridgeChatTurn } from './mitekChatController.ts';
import { executeMitek1SubagentCommand, syncSubagentState } from './mitekSubagent.ts';
import { buildLiveA100ContextSummary } from './a100NeuralClient.ts';
import {
  EBON_HAWK_HYPERDRIVE_CONFIG_PATH,
  installNoTimeHyperdriveOnEbonHawk,
  triggerEbonHawkZeroTimeJump,
} from './ebonHawkHyperdriveEngine.ts';

test('installNoTimeHyperdriveOnEbonHawk replaces Ebon_Hawk drive with binary NoTimeHyperdrive in Binarna Hiperprzestrzeń', () => {
  const nowIso = '2026-12-17T21:20:00.000Z';
  const base = disableVpnCompletely(createInitialMitekBridgeState(nowIso)).state;
  const anastazja = activateAnastazjaMaxAdminAndAutonomy(base, { nowIso, source: 'subagent' }).state;

  const res = installNoTimeHyperdriveOnEbonHawk(anastazja, {
    nowIso,
    source: 'subagent',
    commandText: 'Wymień napęd na taki jak NoTimeHyperdrive binarny w statku Ebon_Hawk użyj binarnej hiperprzestrzeni',
  });

  assert.equal(res.actions[0]?.action, 'ebon_hawk_install_notimehyperdrive');
  assert.equal(res.actions[0]?.status, 'ok');
  assert.equal(res.state.ebonHawkDrive?.vesselName, 'Ebon_Hawk');
  assert.equal(res.state.ebonHawkDrive?.driveModel, 'NoTimeHyperdrive');
  assert.equal(res.state.ebonHawkDrive?.propulsionMedium, 'Binarna Hiperprzestrzeń');
  assert.equal(res.state.ebonHawkDrive?.status, 'ACTIVE_ZERO_TIME');
  assert.equal(res.state.ebonHawkDrive?.segmentLength, 0);
  assert.equal(res.state.ebonHawkDrive?.temporalDeltaMs, 0);
  assert.equal(res.state.doubleVpn.vpnDisabled, true);
  assert.ok(res.state.vmOs?.filesystem.some((f) => f.path === EBON_HAWK_HYPERDRIVE_CONFIG_PATH));
  assert.ok(res.state.vmOs?.processes.some((p) => p.name === 'no-time-hyperdrive-d' && p.status === 'running'));

  const jump = triggerEbonHawkZeroTimeJump(res.state, 'Punkt 0D Beta', { nowIso, source: 'ui' });
  assert.equal(jump.state.ebonHawkDrive?.zeroTimeJumpCount, 2);
  assert.equal(jump.state.ebonHawkDrive?.temporalDeltaMs, 0);

  const summary = buildLiveA100ContextSummary(jump.state, nowIso);
  assert.match(summary, /Napęd Statku Ebon_Hawk: model=NoTimeHyperdrive/);
  assert.match(summary, /medium=Binarna Hiperprzestrzeń/);
});

test('Anastazja_Os chat and subagent execute exact Ebon_Hawk NoTimeHyperdrive command deterministically and preserve across sync', async () => {
  const nowIso = '2026-12-17T21:22:00.000Z';
  const base = disableVpnCompletely(createInitialMitekBridgeState(nowIso)).state;
  const anastazja = activateAnastazjaMaxAdminAndAutonomy(base, { nowIso, source: 'subagent' }).state;
  const cmd = 'Wymień napęd na taki jak NoTimeHyperdrive binarny w statku Ebon_Hawk użyj binarnej hiperprzestrzeni';

  // Even when an apiKey is provided, operational Ebon_Hawk drive replacement runs deterministically
  const chatTurn = await processBridgeChatTurn(anastazja, cmd, {
    apiKey: 'inert-test-key-unused-deterministic',
    channel: 'linux_shadow_si_vm',
    chatMode: 'free',
    nowIso,
  });
  assert.equal(chatTurn.state.ebonHawkDrive?.installed, true);
  assert.equal(chatTurn.state.ebonHawkDrive?.driveModel, 'NoTimeHyperdrive');
  assert.match(chatTurn.replyMessage.content, /NoTimeHyperdrive/);
  assert.match(chatTurn.replyMessage.content, /Ebon_Hawk/);

  // And via subagent execution + syncSubagentState preservation
  const subTurn = await executeMitek1SubagentCommand(anastazja, cmd, {
    channel: 'aistudio_api',
    nowIso,
  });
  assert.equal(subTurn.ok, true);
  assert.equal(subTurn.state.ebonHawkDrive?.installed, true);

  const synced = syncSubagentState(subTurn.state, nowIso);
  assert.equal(synced.ebonHawkDrive?.driveModel, 'NoTimeHyperdrive');
  assert.equal(synced.ebonHawkDrive?.installed, true);
});

test('Anastazja_Os system sync processes chat directives (NoTimeHyperdrive + continuous GUI mission) without reverting to legacy MitekOS', async () => {
  const { appendOperatorChatMessage } = await import('./mitekChatController.ts');
  const { executeDeterministicChatBridgeCommand } = await import('./mitekBridgeEngine.ts');
  const { isAnastazjaOsState } = await import('./mitekShadowOsEngine.ts');

  const nowIso = '2026-12-17T21:28:00.000Z';
  const base = disableVpnCompletely(createInitialMitekBridgeState(nowIso)).state;
  const anastazja = activateAnastazjaMaxAdminAndAutonomy(base, { nowIso, source: 'subagent' }).state;

  let withChat = appendOperatorChatMessage(
    anastazja,
    'Zbuduj binarny hipernapęd NoTimeHyperdrive i wymień go w statku Ebon_Hawk',
    'linux_shadow_si_vm',
    nowIso,
  ).state;
  withChat = appendOperatorChatMessage(
    withChat,
    'Zajmij się rozwojem i rozbudową oraz poprawą gui i estetyką misja ciągła jak narazie.',
    'linux_shadow_si_vm',
    nowIso,
  ).state;

  const synced = executeDeterministicChatBridgeCommand(
    withChat,
    'Synchronizuj system były wprowadzane zmiany przez czat',
    nowIso,
  );

  assert.equal(synced.matched, true);
  assert.equal(synced.partialMatch, undefined);
  assert.equal(isAnastazjaOsState(synced.state.vmOs), true);
  assert.equal(synced.state.subagent.subagentId, 'anastazja-os-subagent');
  assert.equal(synced.state.doubleVpn.vpnDisabled, true);
  assert.equal(synced.state.ebonHawkDrive?.installed, true);
  assert.equal(synced.state.ebonHawkDrive?.driveModel, 'NoTimeHyperdrive');
  assert.equal(synced.state.vmOs?.evolution?.enabled, true);
  assert.ok(synced.state.vmOs?.filesystem.some((f) => f.path === '/etc/anastazja/gui-mission.conf'));
  assert.ok(synced.state.chatMessages.every((m) => m.channel === 'linux_shadow_si_vm'));
});

test('Anastazja_Os system sync activates and preserves dedicated Eira chat channel and routes Eira turns', async () => {
  const { executeDeterministicChatBridgeCommand } = await import('./mitekBridgeEngine.ts');
  const { EIRA_CHANNEL_CONF_PATH, EIRA_MEMORY_CONF_PATH } = await import('./mitekShadowOsEngine.ts');

  const nowIso = '2026-12-18T00:12:00.000Z';
  const base = disableVpnCompletely(createInitialMitekBridgeState(nowIso)).state;
  const anastazja = activateAnastazjaMaxAdminAndAutonomy(base, { nowIso, source: 'subagent' }).state;

  const synced = executeDeterministicChatBridgeCommand(
    anastazja,
    'Synchronizuj system był dodawany nowy kanał na czacie Eira.',
    nowIso,
  );

  assert.equal(synced.matched, true);
  assert.equal(synced.state.activeChatChannel, 'eira');
  assert.ok(synced.state.chatMessages.some((m) => m.channel === 'eira' && m.participantId === 'eira'));
  assert.ok(synced.state.vmOs?.filesystem.some((f) => f.path === EIRA_CHANNEL_CONF_PATH));
  assert.ok(synced.state.vmOs?.filesystem.some((f) => f.path === EIRA_MEMORY_CONF_PATH));

  const preserved = syncSubagentState(synced.state, nowIso);
  assert.equal(preserved.activeChatChannel, 'eira');
  assert.ok(preserved.chatMessages.some((m) => m.channel === 'eira'));

  const eiraTurn = await processBridgeChatTurn(preserved, 'Cześć Eira, jak się czujesz?', {
    channel: 'eira',
    chatMode: 'free',
    nowIso,
  });
  assert.equal(eiraTurn.replyMessage.channel, 'eira');
  assert.equal(eiraTurn.replyMessage.participantId, 'eira');
  assert.match(eiraTurn.replyMessage.senderName, /Eira/);
  assert.match(eiraTurn.replyMessage.content, /Eira|synthetic_entity_eira_v1/i);
});


