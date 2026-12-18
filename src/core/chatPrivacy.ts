import type { MitekBridgeState } from '../types/mitekBridge.ts';

// Includes previews left by older versions. Keep account settings, counters and explicitly saved notes.
export function purgeChatRecords(state: MitekBridgeState): MitekBridgeState {
  const sub = state.subagent;
  const os = state.vmOs;
  const projection = os?.sphericalAi?.lastProjection;
  const isChat = (line: string) => line.includes('Czat z konta anastazja_ai');
  return {
    ...state,
    subagent: {
      ...sub,
      ...(sub.recentCommands[0]?.channel === 'aistudio_chat'
        ? { lastCommandReply: null, lastCommandSummary: null, lastCommandAt: null } : {}),
      recentCommands: sub.recentCommands.filter(item => item.channel !== 'aistudio_chat'),
    },
    missionLog: state.missionLog.filter(m => m.source !== 'chat' && !m.action.endsWith(':aistudio_chat')),
    ...(os ? { vmOs: {
      ...os,
      accounts: os.accounts?.map(a => isChat(a.lastActionSummary ?? '') ? { ...a, lastActionSummary: '' } : a),
      filesystem: os.filesystem.map(item => {
        if (item.path !== '/home/anastazja_ai/memory.log' || !item.content) return item;
        const content = item.content.split('\n').filter(line => !isChat(line)).join('\n');
        return { ...item, content, sizeBytes: new TextEncoder().encode(content).length };
      }),
      ...(projection && os.sphericalAi ? { sphericalAi: {
        ...os.sphericalAi, lastProjection: { ...projection, inputPreview: '' },
      } } : {}),
    } } : {}),
  };
}
