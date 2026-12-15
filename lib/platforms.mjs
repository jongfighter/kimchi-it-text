// 플랫폼 판별과 출력 규약
export function detect(payload, hint) {
  if (payload && payload.toolCall) return 'agy';
  if (hint === 'claude' || hint === 'codex') return hint;
  if (payload && payload.tool_name === 'apply_patch') return 'codex';
  return 'claude';
}

export function isPre(payload, platform) {
  const ev = platform === 'agy' ? payload.hookEventName : payload.hook_event_name;
  return ev === 'PreToolUse';
}

// decision: { block: boolean, message?: string }
export function render(platform, pre, decision, payload = {}) {
  if (platform === 'agy') {
    if (pre) {
      return { code: 0, stdout: JSON.stringify(decision.block ? { decision: 'deny', reason: decision.message } : {}), stderr: '' };
    }
    if (!decision.block) return { code: 0, stdout: '', stderr: '' };
    const r = typeof payload.result === 'string' ? [...payload.result] : [];
    const prev = r.length ? `${r.slice(0, 200).join('')}${r.length > 200 ? '…' : ''}\n\n` : '';
    return { code: 0, stdout: JSON.stringify({ overwriteResult: prev + decision.message }), stderr: '' };
  }
  if (!decision.block) return { code: 0, stdout: '', stderr: '' };
  return { code: 2, stdout: '', stderr: decision.message };
}

