#!/usr/bin/env node
// Build an endgame save using the game's own lz-string UTF16 format.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const LZ = require('lz-string');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAVE_DIR = path.join(ROOT, 'save');
fs.mkdirSync(SAVE_DIR, { recursive: true });

const raw = fs.readFileSync(path.join(ROOT, 'tools', 'exported_save.txt'), 'utf8');
const state = JSON.parse(LZ.decompressFromUTF16(raw));

const SKILLS = ['woodcutting', 'mining', 'fishing', 'exploration', 'smithing', 'cooking',
  'fletching', 'crafting', 'enchanting', 'jewelry', 'combat', 'agility', 'construction'];
const AREAS = ['home', 'coastal', 'forest', 'mountain', 'desert', 'caverns', 'arcane'];

// Whitelist-only edits: never touch IDs, field names, or structural keys.
for (const s of SKILLS) {
  if (state.skills && state.skills[s]) {
    state.skills[s].level = 99;
    state.skills[s].xp = 1e12;
    state.skills[s].actionsCompleted = 1000;
    state.skills[s].currentAction = null;
    state.skills[s].actionStartTime = null;
  }
}
state.currency.gold = 1e9;
state.prestige.points = 1000;
state.prestige.totalPointsEarned = 1000;
state.prestige.prestigeCount = 10;
state.prestige.currentTier = 5;
state.prestige.prestigedSkills = Object.fromEntries(SKILLS.map(s => [s, true]));
state.area.unlockedAreas = [...AREAS];
state.area.discoveredAreas = [...AREAS];
state.area.currentArea = 'arcane';
state.area.exploredPercent = Object.fromEntries(AREAS.map(a => [a, 100]));
state.area.firstTravelCompleted = Object.fromEntries(AREAS.map(a => [a, true]));
state.blessingPoints = 500;
if (state.assistants) {
  for (const k of ['assistant1', 'assistant2']) {
    if (state.assistants[k]) {
      state.assistants[k].unlocked = true;
      state.assistants[k].bondLevel = Object.fromEntries(SKILLS.map(s => [s, 10]));
    }
  }
}
state.tutorial.completed = true;
state.tutorial.enabled = false;
state.tutorial.currentStep = 'done';
state.characterName = '旅人';
state.lastSave = Date.now();
state.totalPlayTime = 3600000;
state.version = '2.34.0';

const compressed = LZ.compressToUTF16(JSON.stringify(state));
const savePath = path.join(SAVE_DIR, 'endgame-v2.34.0.json');
fs.writeFileSync(savePath, compressed, 'utf8');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>苍穹晶境 · 残局存档导入</title>
<style>
  body{font-family:system-ui,"Microsoft YaHei",sans-serif;background:#0f1624;color:#e6edf7;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.7}
  h1{color:#7ef0ea;font-size:24px} .card{background:#182234;border:1px solid #2c3d58;border-radius:12px;padding:20px;margin:18px 0}
  button{background:#2563eb;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer;margin:6px 6px 6px 0}
  button.alt{background:#334155} button.warn{background:#b45309}
  code{background:#0b1220;padding:2px 6px;border-radius:4px;color:#93c5fd;word-break:break-all}
  .warn{color:#fcd34d} .ok{color:#86efac}
</style>
</head>
<body>
<h1>苍穹晶境（Caelumora）· 残局存档导入</h1>
<div class="card">
<p>对应版本：<strong>v2.34.0</strong>　存档位：<code>idle-game-save</code></p>
<p>本存档将 13 项技能设为 99 级、解锁全部 7 个区域、提供 1000 转生点与 10 亿金币，用于直接查看后期界面与汉化效果。不会修改存档 ID 或字段结构，与中英模式完全兼容。</p>
<p class="warn"><strong>⚠️ 导入前请先备份现有存档：</strong>点击下方「导入残局存档」时，会把当前 <code>idle-game-save</code> 自动备份到 <code>idle-game-save.player-backup</code>，可随时一键恢复。</p>
</div>
<div class="card">
<button id="import">导入残局存档</button>
<button id="restore" class="warn">恢复玩家原存档</button>
<button id="copy" class="alt">复制存档码</button>
<button id="download" class="alt">下载存档文件 (.json)</button>
<p id="msg"></p>
</div>
<div class="card">
<h3>使用步骤</h3>
<ol>
<li>建议通过本地静态服务器打开本页与游戏（例如 <code>python -m http.server</code>），确保同源 localStorage 可用。</li>
<li>点击「导入残局存档」，随后会自动打开 <code>../dist/index.html</code>，默认显示简体中文。</li>
<li>如需对照原文，进入游戏「设置 → 常规 → 语言」切换为 English；英→中往返不改动存档。</li>
<li>想回到自己的进度时，回到本页点击「恢复玩家原存档」。</li>
</ol>
<p class="warn">若浏览器直接双击本页（file://）导致 localStorage 受限，可点击「下载存档文件」，在游戏中「设置 → 存档 → 导入存档文件」手动导入。</p>
</div>
<script id="save-data" type="text/plain">${compressed}</script>
<script>
const SAVE_KEY='idle-game-save', BACKUP_KEY='idle-game-save.player-backup';
const DATA=document.getElementById('save-data').textContent;
const msg=document.getElementById('msg');
const say=(s,cls='ok')=>{msg.textContent=s;msg.className=cls};
document.getElementById('import').onclick=()=>{
  try{
    const cur=localStorage.getItem(SAVE_KEY);
    if(cur) localStorage.setItem(BACKUP_KEY,cur);
    localStorage.setItem(SAVE_KEY,DATA);
    localStorage.setItem('caelumora_lang','zh');
    say('残局存档已写入。正在打开游戏…');
    setTimeout(()=>location.href='../dist/index.html',600);
  }catch(e){say('写入失败：'+e.message+'。请改用「下载存档文件」后手动导入。','warn')}
};
document.getElementById('restore').onclick=()=>{
  const b=localStorage.getItem(BACKUP_KEY);
  if(!b) return say('未找到备份存档。','warn');
  localStorage.setItem(SAVE_KEY,b);
  say('已恢复玩家原存档，正在打开游戏…');
  setTimeout(()=>location.href='../dist/index.html',600);
};
document.getElementById('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(DATA);say('存档码已复制。')}
  catch(e){say('复制失败，请使用「下载存档文件」。','warn')}
};
document.getElementById('download').onclick=()=>{
  const blob=new Blob([DATA],{type:'application/octet-stream'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download='endgame-v2.34.0.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  say('存档文件已下载，可在游戏「设置 → 存档 → 导入存档文件」中选择。');
};
</script>
</body>
</html>`;
fs.writeFileSync(path.join(SAVE_DIR, 'import.html'), html, 'utf8');
console.log(`Endgame save written: ${savePath} (${compressed.length} chars) + save/import.html`);
