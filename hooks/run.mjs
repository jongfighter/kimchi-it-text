#!/usr/bin/env node
// 얇은 진입점: lib를 동적으로 불러오고, 어떤 오류도 작업을 막지 않는다. 출력은 한 번만 낸다.
const hint = process.argv[2];
const preHint = process.argv[3] === 'pre';
let done = false;
let sniffedPre = preHint;

function finish(out) {
  if (done) return;
  done = true;
  const code = out.code ?? 0;
  const flush = () => process.exit(code);
  if (out.stderr) process.stderr.write(out.stderr);
  if (out.stdout) process.stdout.write(out.stdout, flush);
  else flush();
}
const safe = () => finish({ code: 0, stdout: hint === 'agy' && sniffedPre ? '{}' : '' });

process.on('uncaughtException', safe);
process.on('unhandledRejection', safe);
setTimeout(safe, 3000).unref();

try {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const text = new TextDecoder('utf-8').decode(Buffer.concat(chunks)).replace(/^﻿/, '');
  const payload = JSON.parse(text);
  if (payload && payload.hookEventName) sniffedPre = payload.hookEventName === 'PreToolUse';
  const { handle } = await import('../lib/handle.mjs');
  finish(handle(payload, hint));
} catch {
  safe();
}
