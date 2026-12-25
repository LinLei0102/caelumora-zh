#!/usr/bin/env node
// Build the Chinese localization into dist/ from backup/original + translations/zh.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'backup', 'original');
const DIST = path.join(ROOT, 'dist');
const EXTRACTED = path.join(ROOT, 'tools', 'extracted.json');
const ZH_FILE = path.join(ROOT, 'translations', 'zh_merged.json');

const zh = JSON.parse(fs.readFileSync(ZH_FILE, 'utf8'));
const extracted = JSON.parse(fs.readFileSync(EXTRACTED, 'utf8'));

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function decodeJS(raw) {
  try { return JSON.parse('"' + raw.replace(/"/g, '\\"') + '"'); }
  catch { return raw.replace(/\\n/g, '\n').replace(/\\'/g, "'"); }
}

// When a replacement is inserted right after `return` (or another identifier/keyword
// with no whitespace), `returnwindow.__T(...)` would parse as an undefined identifier.
// Wrap in parentheses instead: `return(window.__T(...))` — valid JS, byte-revertible.
const GLUED = /[A-Za-z0-9_$]/;
function guard(prevChar, replacement) {
  return prevChar && GLUED.test(prevChar) ? '(' + replacement + ')' : replacement;
}
function patchAll(src, needle, replacement) {
  const parts = src.split(needle);
  if (parts.length === 1) return src;
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) {
    out += guard(parts[i - 1][parts[i - 1].length - 1] || '', replacement) + parts[i];
  }
  return out;
}

console.log('Copying original to dist/ ...');
copyDir(SRC, DIST);

// Group replacements per file
const byFile = new Map();
let translated = 0, skipped = 0;
for (const item of extracted) {
  // Third-party vendor bundles contain no player-visible strings; translating
  // them corrupts internal identifiers and stack traces (e.g. React's " at ").
  if (item.file.startsWith('assets/vendor-')) { skipped++; continue; }
  const t = zh[item.text];
  if (!t || t === item.text) { skipped++; continue; }
  if (!byFile.has(item.file)) byFile.set(item.file, []);
  byFile.get(item.file).push({ ...item, zh: t });
  translated++;
}

for (const [rel, items] of byFile) {
  const p = path.join(DIST, rel);
  if (!fs.existsSync(p)) throw new Error('Missing file in dist: ' + rel);
  let src = fs.readFileSync(p, 'utf8');
  items.sort((a, b) => b.start - a.start);
  let prevEnd = Infinity;
  for (const it of items) {
    if (it.end > prevEnd) throw new Error(`Overlapping replacement in ${rel} at ${it.start}`);
    const actual = it.kind === 'string' ? decodeJS(src.slice(it.start + 1, it.end - 1)) : src.slice(it.start, it.end);
    if (actual !== it.text) {
      throw new Error(`Mismatch in ${rel} @${it.start}: expected ${JSON.stringify(it.text.slice(0, 80))}, got ${JSON.stringify(actual.slice(0, 80))}`);
    }
    // Preserve the original JS literal verbatim as the English branch so A/B revert is byte-exact
    const enLiteral = it.kind === 'string' ? src.slice(it.start, it.end) : JSON.stringify(it.text);
    const replacement = it.kind === 'string'
      ? `window.__T(${enLiteral},${JSON.stringify(it.zh)})`
      : `\${window.__T(${enLiteral},${JSON.stringify(it.zh)})}`;
    src = src.slice(0, it.start) + guard(src[it.start - 1] || '', replacement) + src.slice(it.end);
    prevEnd = it.start;
  }
  fs.writeFileSync(p, src);
}

// Secondary pass: exact literal patches for UI strings missed by AST filters
const jsFiles = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js')) jsFiles.push(p);
  }
})(path.join(DIST, 'assets'));
const extraFiles = ['translations/extra_core.json', 'translations/ui_polish.json', 'translations/description_polish.json', 'translations/wiki_polish.json', 'translations/changelog_polish.json']
  .map(f => path.join(ROOT, f)).filter(f => fs.existsSync(f));
let extraHits = 0;
for (const extraFile of extraFiles) {
  const extra = JSON.parse(fs.readFileSync(extraFile, 'utf8'));
  for (const p of jsFiles) {
    let src = fs.readFileSync(p, 'utf8');
    for (const [en, cn] of Object.entries(extra)) {
      const isTemplate = en.includes('${');
      const styles = isTemplate
        ? [['`' + en + '`', '`' + en + '`', '`' + cn + '`']]
        : [[JSON.stringify(en), JSON.stringify(en), JSON.stringify(cn)]];
      if (!isTemplate && !en.includes('`') && !cn.includes('`')) {
        styles.push(['`' + en + '`', '`' + en + '`', '`' + cn + '`']);
      }
      if (!isTemplate) {
        const sqBase = en.replace(/'/g, "\\'");
        for (const body of [sqBase.replace(/"/g, '\\"'), sqBase]) {
          if (!styles.some(s => s[0] === "'" + body + "'")) {
            styles.push(["'" + body + "'", "'" + body + "'", JSON.stringify(cn)]);
          }
        }
      }
      for (const [needle, enLit, cnLit] of styles) {
        const replacement = `window.__T(${enLit},${cnLit})`;
        const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('(?<!\\()' + escaped, 'g');
        const matches = src.match(re);
        if (matches) {
          src = src.replace(re, (m, offset, full) => {
            extraHits++;
            return guard(full[offset - 1] || '', replacement);
          });
        }
      }
    }
    fs.writeFileSync(p, src);
  }
}

// Template patches where Chinese intentionally drops English pluralization or uses CJK punctuation
const TEMPLATE_PATCHES = [
  ['`You: ${n.join(", ")}`', 'window.__T(`You: ${n.join(", ")}`,`你：${n.join("、")}`)'],
  ['`${f(n)} clear${n!==1?"s":""} so far`', 'window.__T(`${f(n)} clear${n!==1?"s":""} so far`,`至今已通关 ${f(n)} 次`)'],
  ['`${window.__T("Kill each dungeon enemy before its enrage timer or it gains +","在狂暴计时前击败每只地下城敌人，否则获得 +")}${yH}% damage and defenses.`',
   'window.__T(`Kill each dungeon enemy before its enrage timer or it gains +${yH}% damage and defenses.`,`在狂暴计时结束前击败每只地下城敌人，否则其伤害与防御 +${yH}%。`)'],
  ['`${window.__T("At total level ","总等级达到 ")}${gr}, Choose your path asks for your race and class (Insano: at creation).`',
   'window.__T(`At total level ${gr}, Choose your path asks for your race and class (Insano: at creation).`,`总等级达到 ${gr} 时，「选择你的道路」会要求选择种族与职业（疯狂模式在创建角色时选择）。`)'],
  ['`${window.__T("Open-world enemies +","开放世界敌人 +")}${Math.round((dr-1)*100)}% HP, armor, damage, accuracy and evasion`',
   'window.__T(`Open-world enemies +${Math.round((dr-1)*100)}% HP, armor, damage, accuracy and evasion`,`开放世界敌人 +${Math.round((dr-1)*100)}% 生命、护甲、伤害、精准与闪避`)'],
  ['`${vu(e.armorMultiplier)} armor`', 'window.__T(`${vu(e.armorMultiplier)} armor`,`${vu(e.armorMultiplier)} 护甲`)'],
  ['`${vu(e.evasionMultiplier)} evasion`', 'window.__T(`${vu(e.evasionMultiplier)} evasion`,`${vu(e.evasionMultiplier)} 闪避`)'],
  ['`${vu(e.hpMultiplier)} max HP`', 'window.__T(`${vu(e.hpMultiplier)} max HP`,`${vu(e.hpMultiplier)} 最大生命`)'],
  ['`${e.mainRolls}${window.__T(" rolls per "," 次判定 / ")}${t}`',
   'window.__T(`${e.mainRolls} rolls per ${t}`,`每次通关抽取 ${e.mainRolls} 次`)'],
  ['`${window.__T("independent roll each ","每次独立判定 ")}${t}${window.__T("; about ","；约 ")}${i} h at base speed; cosmetic`',
   'window.__T(`independent roll each ${t}; about ${i} h at base speed; cosmetic`,`每次通关独立判定；基础速度约 ${i} 小时；纯外观`)'],
  ['`${window.__T("independent roll each ","每次独立判定 ")}${t}; cosmetic`',
   'window.__T(`independent roll each ${t}; cosmetic`,`每次通关独立判定；纯外观`)'],
  ['`${e.nodeName} Unlocked!`', '`${window.__TD(e.nodeName)}${window.__T(" Unlocked!"," 已解锁！")}`'],
  ['`${e.nodeName} Upgraded!`', '`${window.__TD(e.nodeName)}${window.__T(" Upgraded!"," 已升级！")}`'],
  ['`${d}d ${N}h ${g}m`', 'window.__T(`${d}d ${N}h ${g}m`,`${d} 天 ${N} 小时 ${g} 分`)'],
  ['`${t}h ${g}m`', 'window.__T(`${t}h ${g}m`,`${t} 小时 ${g} 分`)'],
  ['`${g}m ${f}s`', 'window.__T(`${g}m ${f}s`,`${g} 分 ${f} 秒`)'],
  ['`+${t}% Attack Power`', 'window.__T(`+${t}% Attack Power`,`+${t}% 攻击力`)'],
  ['`+${(e*100).toFixed(2)}% attack power`', 'window.__T(`+${(e*100).toFixed(2)}% attack power`,`+${(e*100).toFixed(2)}% 攻击力`)'],
  // Xg() bonus formatter (separate from wikiFormatters)
  ['`${s}${t}% Action Speed`', 'window.__T(`${s}${t}% Action Speed`,`${s}${t}% 动作速度`)'],
  ['`+${t}% ${e.skill?`${e.skill} `:""}Action Speed`',
   'window.__T(`+${t}% ${e.skill?`${e.skill} `:""}Action Speed`,`+${t}% ${e.skill?window.__TD(e.skill)+" ":""}动作速度`)'],
  ['`${s}${t}% XP Gain`', 'window.__T(`${s}${t}% XP Gain`,`${s}${t}% 经验获取`)'],
  ['`${s}${t}% Mastery XP`', 'window.__T(`${s}${t}% Mastery XP`,`${s}${t}% 精通经验`)'],
  ['`+${(e.value*100).toFixed(2)}% Crit Chance`', 'window.__T(`+${(e.value*100).toFixed(2)}% Crit Chance`,`+${(e.value*100).toFixed(2)}% 暴击率`)'],
  ['`+${(e.value*100).toFixed(2)}% Lifesteal`', 'window.__T(`+${(e.value*100).toFixed(2)}% Lifesteal`,`+${(e.value*100).toFixed(2)}% 生命偷取`)'],
  ['`+${(e.value*100).toFixed(2)}% Damage Reduction`', 'window.__T(`+${(e.value*100).toFixed(2)}% Damage Reduction`,`+${(e.value*100).toFixed(2)}% 伤害减免`)'],
  ['`+${(e.value*100).toFixed(2)}% Attack Speed`', 'window.__T(`+${(e.value*100).toFixed(2)}% Attack Speed`,`+${(e.value*100).toFixed(2)}% 攻击速度`)'],
  ['` (${e.skill})`', '` (${window.__TD(e.skill)})`'],
  ['`+${(km*100).toFixed(2)}% attack power`', 'window.__T(`+${(km*100).toFixed(2)}% attack power`,`+${(km*100).toFixed(2)}% 攻击力`)']
];
for (const [from, to] of TEMPLATE_PATCHES) {
  for (const p of jsFiles) {
    let src = fs.readFileSync(p, 'utf8');
    if (!src.includes(from)) continue;
    src = patchAll(src, from, to);
    fs.writeFileSync(p, src);
  }
}

// wikiFormatters achievement-objective templates: main pass already wrapped leading fragments,
// so wrap the whole partially-translated template once more (A/B revert restores the exact form).
const FORMATTER_PATCHES = [
  ['${window.__T("Reach level ","达到等级 ")}${a} in any skill', '达到等级 ${a}（任一技能）'],
  ['${window.__T("Reach level ","达到等级 ")}${a} in all skills', '所有技能均达到等级 ${a}'],
  ['${window.__T("Reach mastery level ","达到精通等级 ")}${a}${window.__T(" for "," 持续 ")}${(r==null?void 0:r.name)??i}', '达到精通等级 ${a}：${(r==null?void 0:r.name)??i}'],
  ['${window.__T("Reach mastery level ","达到精通等级 ")}${a}', '达到精通等级 ${a}'],
  ['${window.__T("Collect ","收集 ")}${a} of a resource', '收集任意 ${a} 份资源'],
  ['${window.__T("Earn ","获得 ")}${a.toLocaleString()} total XP', '累计获得 ${a.toLocaleString()} 经验'],
  ['${window.__T("Max mastery on ","最高精通：")}${a} actions', '${a} 项动作达到最高精通'],
  ['${window.__T("Kill ","击杀 ")}${(r==null?void 0:r.name)??i} ${a} times', '击杀 ${(r==null?void 0:r.name)??i} ${a} 次'],
  ['${window.__T("Kill enemies ","击杀敌人 ")}${a} times', '击杀敌人 ${a} 次'],
  ['${window.__T("Prestige ","转生 ")}${a} skills', '转生 ${a} 门技能'],
  ['${window.__T("Complete ","完成 ")}${a} quests', '完成 ${a} 个任务'],
  ['${window.__T("Reach ","达到 ")}${r} rep with any faction', '与任一阵营达到 ${r} 声望'],
  ['${window.__T("Reach ","达到 ")}${r}${window.__T(" rep with "," 声望（与 ")}${a} factions', '与 ${a} 个阵营达到 ${r} 声望'],
  ['${window.__T("Reach ","达到 ")}${r} rep with any guild', '与任一公会达到 ${r} 声望'],
  ['${window.__T("Reach ","达到 ")}${r}${window.__T(" rep with "," 声望（与 ")}${a} guilds', '与 ${a} 个公会达到 ${r} 声望'],
  ['${e.statisticKey?d(e.statisticKey):"statistic"}: ${a.toLocaleString()}', '${e.statisticKey?d(e.statisticKey):"统计"}: ${a.toLocaleString()}'],
  ['${((_=e.statisticKeys)==null?void 0:_.map(d).join(", "))??"statistics"}: ${a.toLocaleString()}', '${((_=e.statisticKeys)==null?void 0:_.map(d).join("、"))??"统计"}: ${a.toLocaleString()}']
];
{
  const p = path.join(DIST, 'assets', 'wikiFormatters-56-eJdT5.js');
  let src = fs.readFileSync(p, 'utf8');
  for (const [from, zh] of FORMATTER_PATCHES) {
    if (!src.includes('`' + from + '`')) throw new Error('Formatter patch anchor missing: ' + from);
    src = patchAll(src, '`' + from + '`', 'window.__T(`' + from + '`,`' + zh + '`)');
  }
  fs.writeFileSync(p, src);
}

// Wrap dynamic data-driven enum labels at display sites only (preserves en mode verbatim)
const DYN_PATCHES = [
  ['assets/RacePicker-CFhf5IFm.js', '[t.specialtySkill,window.__T(" specialty"," 专精")]', '[window.__TD(t.specialtySkill),window.__T(" specialty"," 专精")]'],
  ['assets/RacePicker-CFhf5IFm.js', '[t.primarySkill,window.__T(" primary"," 主要")]', '[window.__TD(t.primarySkill),window.__T(" primary"," 主要")]'],
  ['assets/RaceSelectionModal-D3V7Lt8g.js', '[t.specialtySkill,window.__T(" specialty"," 专精")]', '[window.__TD(t.specialtySkill),window.__T(" specialty"," 专精")]'],
  ['assets/RaceSelectionModal-D3V7Lt8g.js', 'children:t.specialtySkill', 'children:window.__TD(t.specialtySkill)'],
  ['assets/CharacterPanel-B5FqV4Xh.js', 'children:S.specialty', 'children:window.__TD(S.specialty)'],
  ['assets/CharacterPanel-B5FqV4Xh.js', 'children:ve[S.assignedSkill]', 'children:window.__TD(ve[S.assignedSkill])'],
  ['assets/index-_slAfgWJ.js', 'children:[s.tier,window.__T(" Tier"," 阶位")]', 'children:[window.__TD(s.tier),window.__T(" Tier"," 阶位")]'],
  ['assets/index-_slAfgWJ.js', 'children:s.category', 'children:window.__TD(s.category)'],
  ['assets/index-_slAfgWJ.js',
   'const t=e.skill.charAt(0).toUpperCase()+e.skill.slice(1),s=gf(e.skill,e.oldLevel,e.newLevel)',
   'const t=window.__TD(e.skill.charAt(0).toUpperCase()+e.skill.slice(1)),s=gf(e.skill,e.oldLevel,e.newLevel)'],
  ['assets/index-_slAfgWJ.js', '! +10 Prestige Points!', '${window.__T("! +10 Prestige Points!","！+10 转生点数！")}'],
  ['assets/index-_slAfgWJ.js', 'T=`1x ${s.name}`', 'T=`1x ${window.__TD(s.name)}`'],
  ['assets/index-DyCo0gY8.js', 'children:s.category', 'children:window.__TD(s.category)'],
  ['assets/index-DyCo0gY8.js', 'window.__T(" Cost: "," 消耗："),C(m)," ","gold"', 'window.__T(" Cost: "," 消耗："),C(m)," ",window.__T("gold","金币")'],
  ['assets/index-DyCo0gY8.js', '} gold`', '}${window.__T(" gold"," 金币")}`'],
  ['assets/index-_slAfgWJ.js',
   '${window.__T("You earned a ","你获得了一 ")}${e.skill} skill point.',
   '${window.__T("You earned a ","你获得了一 ")}${window.__TD(e.skill)} skill point.'],
  ['assets/index-ZoCQbOzD.js', 'children:a.difficulty.toUpperCase()', 'children:window.__TD(a.difficulty.toUpperCase())'],
  ['assets/index-ZoCQbOzD.js',
   '["+",a.rewards.boostReward.value,"% ",a.rewards.boostReward.type," (",Math.round(a.rewards.boostReward.duration/6e4),"m)"]',
   '["+",a.rewards.boostReward.value,window.__T("% ","% "),window.__TD(a.rewards.boostReward.type),window.__T(" (","（"),Math.round(a.rewards.boostReward.duration/6e4),window.__T("m)"," 分钟）")]'],
  ['assets/index-ZoCQbOzD.js', '${t.skill?w(t.skill):"skill"}', '${t.skill?window.__TD(w(t.skill)):window.__T("skill","技能")}'],
  ['assets/index-ZoCQbOzD.js', ':"resources"', ':window.__T("resources","资源")'],
  ['assets/index-_slAfgWJ.js',
   'const X=te.skill.charAt(0).toUpperCase()+te.skill.slice(1);',
   'const X=window.__TD(te.skill.charAt(0).toUpperCase()+te.skill.slice(1));'],
  ['assets/index-_slAfgWJ.js',
   'Y==="speed"?"speed":window.__T("XP","经验")',
   'Y==="speed"?window.__T("speed","速度"):window.__T("XP","经验")'],
  ['assets/index-_slAfgWJ.js',
   '${window.__T(" (Lv.","（等级")}${z})',
   '${window.__T(" (Lv.","（等级")}${z}${window.__T(")","）")}']
];
for (const [rel, from, to] of DYN_PATCHES) {
  const p = path.join(DIST, rel);
  let src = fs.readFileSync(p, 'utf8');
  const c = src.split(from).length - 1;
  if (c < 1) throw new Error(`Dynamic patch anchor missing in ${rel}: ${from}`);
  src = src.split(from).join(to);
  fs.writeFileSync(p, src);
}

// Pass: mixed-language leaks found in live DOM audits (templated tails, slot keys,
// node states, bonus formatters). All replacements stay __T/__TD-shaped so the
// English branch reverts byte-for-byte in ab_regression.mjs.
const LEAK_PATCHES = [
  ['assets/CharacterPanel-B5FqV4Xh.js',
   'y=s.replace(/([A-Z])/g," $1").replace(/(\\d+)$/," $1").replace(/^./,m=>m.toUpperCase()).trim()',
   'y=window.__TD(s.replace(/([A-Z])/g," $1").replace(/(\\d+)$/," $1").replace(/^./,m=>m.toUpperCase()).trim())'],
  ['assets/CharacterPanel-B5FqV4Xh.js', 'const l=pr(t.slot);', 'const l=window.__TD(pr(t.slot));'],
  ['assets/CharacterPanel-B5FqV4Xh.js', 'children:"act/hr"', 'children:window.__T("act/hr","次/小时")'],
  ['assets/CharacterPanel-B5FqV4Xh.js',
   '`${window.__T("Craft a Basic Belt (Crafting ","制作一条基础腰带（制作 ")}${zt}) and equip it to unlock tool slots.`',
   'window.__T(`Craft a Basic Belt (Crafting ${zt}) and equip it to unlock tool slots.`,`制作一条基础腰带（制作 ${zt}）并装备以解锁工具槽位。`)'],
  ['assets/SkillTreePanel-C60Ppk1N.js',
   '"aria-label":`${h.name} · ${d.replace("_"," ")}`',
   '"aria-label":`${h.name} · ${window.__TD(d.replace("_"," "))}`'],
  ['assets/SkillTreePanel-C60Ppk1N.js',
   '"aria-label":`${s.name} · ${t.replace("_"," ")}`',
   '"aria-label":`${s.name} · ${window.__TD(t.replace("_"," "))}`'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("(you have ","（你拥有 ")}${a}, ${I} to go)`',
   'window.__T(`(you have ${a}, ${I} to go)`,`（你拥有 ${a}，还差 ${I}）`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("🔒 Unlocks at total level ","🔒 总等级达到 ")}${xt.tasks.unlockLevel} (${Math.max(0,xt.tasks.unlockLevel-f)} levels to go)`',
   'window.__T(`🔒 Unlocks at total level ${xt.tasks.unlockLevel} (${Math.max(0,xt.tasks.unlockLevel-f)} levels to go)`,`🔒 总等级达到 ${xt.tasks.unlockLevel}（还差 ${Math.max(0,xt.tasks.unlockLevel-f)} 级）`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("🔒 Unlocks at total level ","🔒 总等级达到 ")}${xt.shop.unlockLevel} (${Math.max(0,xt.shop.unlockLevel-f)} levels to go)`',
   'window.__T(`🔒 Unlocks at total level ${xt.shop.unlockLevel} (${Math.max(0,xt.shop.unlockLevel-f)} levels to go)`,`🔒 总等级达到 ${xt.shop.unlockLevel}（还差 ${Math.max(0,xt.shop.unlockLevel-f)} 级）`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Lv ","等级 ")}${e} · Prestige`',
   'window.__T(`Lv ${e} · Prestige`,`等级 ${e} · 转生`)'],
  ['assets/index-_slAfgWJ.js',
   '"aria-label":`${t} mastery`',
   '"aria-label":window.__T(`${t} mastery`,`${window.__TD(t)} 精通`)'],
  ['assets/index-_slAfgWJ.js',
   'Z=`${p}: locked`',
   'Z=window.__T(`${p}: locked`,`${p}：未解锁`)'],
  ['assets/index-_slAfgWJ.js',
   'Z=`${p}: not here`',
   'Z=window.__T(`${p}: not here`,`${p}：不在此处`)'],
  ['assets/index-_slAfgWJ.js',
   '"aria-label":`${p}: build`',
   '"aria-label":window.__T(`${p}: build`,`${p}：建造`)'],
  ['assets/index-_slAfgWJ.js',
   'a.note=`${window.__T("independent roll each ","每次独立判定 ")}${t}`',
   'a.note=`${window.__T("independent roll each ","每次独立判定 ")}${window.__TD(t)}`'],
  ['assets/index-_slAfgWJ.js',
   'const s=e.targetSkill?e.targetSkill.charAt(0).toUpperCase()+e.targetSkill.slice(1):window.__T("linked skill","关联技能");',
   'const s=e.targetSkill?window.__TD(e.targetSkill.charAt(0).toUpperCase()+e.targetSkill.slice(1)):window.__T("linked skill","关联技能");'],
  // Quest board: reputation tiers, navigation targets, and frozen save-game quest text
  ['assets/QuestBoardModal-P6OJDnjg.js',
   'const r=a.charAt(0).toUpperCase()+a.slice(1);',
   'const r=window.__TD(a.charAt(0).toUpperCase()+a.slice(1));'],
  ['assets/QuestBoardModal-P6OJDnjg.js',
   '${window.__T(" rep ("," 声望（")}${e}+) with the issuer',
   '${window.__T(" rep ("," 声望（")}${e}+)${window.__T(" with the issuer"," 与发布者")}'],
  ['assets/QuestBoardModal-P6OJDnjg.js',
   '`${window.__T("Navigate to ","前往 ")}${d.skill}`:d.areaId?`${window.__T("Travel to ","前往 ")}${d.areaId}`',
   '`${window.__T("Navigate to ","前往 ")}${window.__TD(d.skill)}`:d.areaId?`${window.__T("Travel to ","前往 ")}${window.__TD(d.areaId)}`'],
  ['assets/QuestBoardModal-P6OJDnjg.js', 'children:e.description', 'children:window.__TL(e.description)'],
  ['assets/QuestBoardModal-P6OJDnjg.js', 'children:e.name', 'children:window.__TL(e.name)'],
  ['assets/QuestBoardModal-P6OJDnjg.js', 'children:i.description', 'children:window.__TL(i.description)'],
  ['assets/QuestBoardModal-P6OJDnjg.js', 'children:e.title', 'children:window.__TL(e.title)'],
  ['assets/index-_slAfgWJ.js',
   'description:`${window.__T("Travel to ","前往 ")}${u.replace(/_/g," ")}`',
   'description:`${window.__T("Travel to ","前往 ")}${window.__TD(u.replace(/_/g," "))}`'],
  // Bonus overview formatters and completion-log skill names
  ['assets/index-_slAfgWJ.js',
   'const n=s?s.charAt(0).toUpperCase()+s.slice(1):""',
   'const n=s?window.__TD(s.charAt(0).toUpperCase()+s.slice(1)):""'],
  ['assets/index-_slAfgWJ.js',
   '`+${(Rs.resource.xpGainBonus*100).toFixed(2)}% ${t} XP`',
   'window.__T(`+${(Rs.resource.xpGainBonus*100).toFixed(2)}% ${t} XP`,`+${(Rs.resource.xpGainBonus*100).toFixed(2)}% ${window.__TD(t)} 经验`)'],
  ['assets/index-_slAfgWJ.js',
   '`+${(Rs.action.actionSpeedBonus*100).toFixed(2)}% ${t.skill} speed`',
   'window.__T(`+${(Rs.action.actionSpeedBonus*100).toFixed(2)}% ${t.skill} speed`,`+${(Rs.action.actionSpeedBonus*100).toFixed(2)}% ${window.__TD(t.skill)} 速度`)'],
  ['assets/index-_slAfgWJ.js',
   '`+${(Rs.gem.masteryXpBonus*100).toFixed(2)}% ${t.sourceSkill} mastery XP`',
   'window.__T(`+${(Rs.gem.masteryXpBonus*100).toFixed(2)}% ${t.sourceSkill} mastery XP`,`+${(Rs.gem.masteryXpBonus*100).toFixed(2)}% ${window.__TD(t.sourceSkill)} 精通经验`)'],
  ['assets/index-_slAfgWJ.js',
   '`+${(Rs.skillMilestone.xpGainBonus*100).toFixed(2)}% ${e} XP`',
   'window.__T(`+${(Rs.skillMilestone.xpGainBonus*100).toFixed(2)}% ${e} XP`,`+${(Rs.skillMilestone.xpGainBonus*100).toFixed(2)}% ${window.__TD(e)} 经验`)'],
  ['assets/CharacterPanel-B5FqV4Xh.js',
   '`${se(l.skill)}: +${a} XP`',
   'window.__T(`${se(l.skill)}: +${a} XP`,`${window.__TD(se(l.skill))}: +${a} 经验`)'],
  ['assets/AssistantsPanel-nsvlJ1x_.js',
   '`${E(a)} XP · Max bond reached`',
   'window.__T(`${E(a)} XP · Max bond reached`,`${E(a)} 经验 · 羁绊已达上限`)'],
  ['assets/index-_slAfgWJ.js',
   'hint:r?i:n?window.__T("Mine it in Mining","在采矿中开采"):`${window.__T("Travel to ","前往 ")}${a}`',
   'hint:r?i:n?window.__T("Mine it in Mining","在采矿中开采"):`${window.__T("Travel to ","前往 ")}${window.__TD(a)}`'],
  // Shared prepositions (" for " -> " 持续 ", " with " -> " 附带 ", " per " -> " 每次 ")
  // produced unnatural literal translations; localize whole sentences at each site.
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("From ","来自 ")}${e.factionName}${window.__T(" for "," 持续 ")}${e.cost}g.`',
   'window.__T(`From ${e.factionName} for ${e.cost}g.`,`来自${e.factionName}，花费 ${e.cost} 金币。`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Rerolled ","已重掷 ")}${(p==null?void 0:p.icon)||"💎"} ${(p==null?void 0:p.name)||window.__T("Gem","宝石")}${window.__T(" for "," 持续 ")}${c} gold`',
   'window.__T(`Rerolled ${(p==null?void 0:p.icon)||"💎"} ${(p==null?void 0:p.name)||"Gem"} for ${c} gold`,`已重掷 ${(p==null?void 0:p.icon)||"💎"} ${(p==null?void 0:p.name)||"宝石"}，花费 ${c} 金币`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Sold ","售出 ")}${(p==null?void 0:p.icon)||"💎"} ${(p==null?void 0:p.name)||window.__T("Gem","宝石")}${window.__T(" for "," 持续 ")}${c} gold`',
   'window.__T(`Sold ${(p==null?void 0:p.icon)||"💎"} ${(p==null?void 0:p.name)||"Gem"} for ${c} gold`,`售出 ${(p==null?void 0:p.icon)||"💎"} ${(p==null?void 0:p.name)||"宝石"}，获得 ${c} 金币`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Purchased ","已购买 ")}${a.name}${window.__T(" for "," 持续 ")}${(u-p).toLocaleString()}${window.__T(" gold ("," 金币（")}${p.toLocaleString()} refunded)`',
   'window.__T(`Purchased ${a.name} for ${(u-p).toLocaleString()} gold (${p.toLocaleString()} refunded)`,`已购买 ${a.name}，花费 ${(u-p).toLocaleString()} 金币（退还 ${p.toLocaleString()} 金币）`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Purchased ","已购买 ")}${a.name}${window.__T(" for "," 持续 ")}${u.toLocaleString()} gold`',
   'window.__T(`Purchased ${a.name} for ${u.toLocaleString()} gold`,`已购买 ${a.name}，花费 ${u.toLocaleString()} 金币`)'],
  ['assets/index-_slAfgWJ.js',
   '`${e.assistantName}${window.__T(" reached Bond Level "," 达到羁绊等级 ")}${e.newLevel}${window.__T(" with "," 与 ")}${e.skill}!`',
   'window.__T(`${e.assistantName} reached Bond Level ${e.newLevel} with ${e.skill}!`,`${e.assistantName} 与 ${window.__TD(e.skill)} 的羁绊达到 ${e.newLevel} 级！`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Reputation dropped below ","声望跌破 ")}${of()}${window.__T(" with "," 与 ")}${R}`',
   'window.__T(`Reputation dropped below ${of()} with ${R}`,`与 ${R} 的声望跌破 ${of()}`)'],
  ['assets/index-_slAfgWJ.js',
   '`+${W.amount} ${Re}${window.__T(" per "," 每 ")}${W.everyN}`',
   'window.__T(`+${W.amount} ${Re} per ${W.everyN}`,`每 ${W.everyN} 次行动 +${W.amount} ${Re}`)'],
  ['assets/index-_slAfgWJ.js',
   '`+${H.amount}${window.__T(" per "," 每 ")}${H.everyN}`',
   'window.__T(`+${H.amount} per ${H.everyN}`,`每 ${H.everyN} 次行动 +${H.amount}`)'],
  // " in " -> " 于 " literal translations produced awkward word order in notifications
  ['assets/CharacterPanel-B5FqV4Xh.js',
   '`${window.__T("Combat operation ","战斗作战 ")}${t.completed?"completed":"ended"}${window.__T(" in "," 于 ")}${a}: ${f(t.unitsKilled)} units defeated`',
   'window.__T(`Combat operation ${t.completed?"completed":"ended"} in ${a}: ${f(t.unitsKilled)} units defeated`,`${a} 的战斗行动${t.completed?"已完成":"已结束"}：击败 ${f(t.unitsKilled)} 个单位`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Level ","等级 ")}${e.newLevel}${window.__T(" in "," 于 ")}${t}${window.__T("! +10 Prestige Points!","！+10 转生点数！")}`',
   'window.__T(`Level ${e.newLevel} in ${t}! +10 Prestige Points!`,`${t} 达到等级 ${e.newLevel}！+10 转生点数！`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("You reached level ","你已到达等级 ")}${e.newLevel}${window.__T(" in "," 于 ")}${t}`',
   'window.__T(`You reached level ${e.newLevel} in ${t}`,`${t} 已达到等级 ${e.newLevel}`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Defeated ","已击败 ")}${e.unitsKilled} ${e.factionName}${window.__T(" unit"," 名单位")}${e.unitsKilled===1?"":"s"}${window.__T(" in "," 于 ")}${e.areaName}${t}.`',
   'window.__T(`Defeated ${e.unitsKilled} ${e.factionName} unit${e.unitsKilled===1?"":"s"} in ${e.areaName}${t}.`,`在 ${e.areaName} 击败 ${e.unitsKilled} 个${e.factionName}单位${t}。`)'],
  ['assets/index-_slAfgWJ.js',
   '`${e.factionName}${window.__T(" refuses "," 拒绝 ")}${e.actionName}${window.__T(" in "," 于 ")}${e.areaName}. Repair reputation, build a facility, or travel home.`',
   'window.__T(`${e.factionName} refuses ${e.actionName} in ${e.areaName}. Repair reputation, build a facility, or travel home.`,`${e.factionName} 拒绝你在 ${e.areaName} 使用 ${e.actionName}。请修复声望、建造设施或返回家园。`)'],
  ['assets/index-_slAfgWJ.js',
   '`${((t=Ct(e.buildingId))==null?void 0:t.name)??e.buildingId}${window.__T(" in "," 于 ")}${((s=Ze(e.areaId))==null?void 0:s.name)??e.areaId} is built.`',
   'window.__T(`${((t=Ct(e.buildingId))==null?void 0:t.name)??e.buildingId} in ${((s=Ze(e.areaId))==null?void 0:s.name)??e.areaId} is built.`,`${((t=Ct(e.buildingId))==null?void 0:t.name)??e.buildingId} 已在 ${((s=Ze(e.areaId))==null?void 0:s.name)??e.areaId} 建成。`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Build a ","建造 ")}${et}${window.__T(" in "," 于 ")}${ke}${window.__T(" to sell to "," 出售给 ")}${Pe}.`',
   'window.__T(`Build a ${et} in ${ke} to sell to ${Pe}.`,`需在 ${ke} 建造 ${et} 才能向 ${Pe} 出售。`)'],
  ['assets/wikiFormatters-56-eJdT5.js',
   '`${window.__T("Reach level ","达到等级 ")}${a}${window.__T(" in "," 于 ")}${c(t)}`',
   'window.__T(`Reach level ${a} in ${c(t)}`,`${c(t)} 达到等级 ${a}`)'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Knocked out fighting ","在与…战斗时被击倒")}${e.factionName}${window.__T(" in "," 于 ")}${e.areaName}${window.__T(". Combat stopped.","。战斗已停止。")}${t}${window.__T(" You can launch against them again in "," 你可以在 ")}${e.cooldownMinutes} minutes.`',
   'window.__T(`Knocked out fighting ${e.factionName} in ${e.areaName}. Combat stopped.${t} You can launch against them again in ${e.cooldownMinutes} minutes.`,`你在 ${e.areaName} 与 ${e.factionName} 交战时倒下。战斗已停止。${t} 你可以在 ${e.cooldownMinutes} 分钟后再次发起进攻。`)'],
  ['assets/index-_slAfgWJ.js',
   '`${e.buildingName}${window.__T(" in "," 于 ")}${e.areaName}${window.__T(" is now Tier "," 现为阶位 ")}${e.newTier}${t?window.__T(" (max).","（上限）。"):"."}`',
   'window.__T(`${e.buildingName} in ${e.areaName} is now Tier ${e.newTier}${t?" (max).":"."}`,`${e.areaName} 的 ${e.buildingName} 现为阶位 ${e.newTier}${t?"（上限）。":"。"}`)'],
  // Dynamic skill names inside level-perk and area-building bonus labels
  ['assets/index-_slAfgWJ.js',
   'AS={speed:"speed",xp:window.__T("XP","经验"),accuracy:"accuracy",build:window.__T("build progress","建造进度")};',
   'AS={speed:window.__T("speed","速度"),xp:window.__T("XP","经验"),accuracy:window.__T("accuracy","精准"),build:window.__T("build progress","建造进度")};'],
  ['assets/index-_slAfgWJ.js',
   'const r=`+3% ${e.charAt(0).toUpperCase()+e.slice(1)} ${AS[t]}`;',
   'const r=`+3% ${window.__TD(e.charAt(0).toUpperCase()+e.slice(1))} ${AS[t]}`;'],
  ['assets/index-_slAfgWJ.js',
   'description:`+${Math.round(f[k]*100)}% ${t.charAt(0).toUpperCase()+t.slice(1)} XP`',
   'description:window.__T(`+${Math.round(f[k]*100)}% ${t.charAt(0).toUpperCase()+t.slice(1)} XP`,`${window.__TD(t.charAt(0).toUpperCase()+t.slice(1))}经验 +${Math.round(f[k]*100)}%`)'],
  ['assets/index-_slAfgWJ.js',
   'const N=d==="speed_bonus"?`-${Math.round(u[k]*100)}% ${t.charAt(0).toUpperCase()+t.slice(1)} action time`:`+${Math.round(u[k]*100)}% ${t.charAt(0).toUpperCase()+t.slice(1)} resource yield`;',
   'const N=d==="speed_bonus"?window.__T(`-${Math.round(u[k]*100)}% ${t.charAt(0).toUpperCase()+t.slice(1)} action time`,`${window.__TD(t.charAt(0).toUpperCase()+t.slice(1))}行动时间 -${Math.round(u[k]*100)}%`):window.__T(`+${Math.round(u[k]*100)}% ${t.charAt(0).toUpperCase()+t.slice(1)} resource yield`,`${window.__TD(t.charAt(0).toUpperCase()+t.slice(1))}资源产出 +${Math.round(u[k]*100)}%`);'],
  ['assets/index-_slAfgWJ.js',
   '{label:"SELL",rgb:"74, 222, 128"',
   '{label:window.__T("SELL","出售"),rgb:"74, 222, 128"'],
  ['assets/EquipPickerModal-TmO_Iotq.js',
   'title:`${window.__T("Equip · ","装备 · ")}${c}`',
   'title:`${window.__T("Equip · ","装备 · ")}${window.__TD(c)}`'],
  // Shop / notification reward lines must show resource display names, not raw IDs
  ['assets/index-DyCo0gY8.js',
   'i.resources.map(w=>`${w.amount}x ${w.id}`).join(", ")',
   'i.resources.map(w=>window.__T(`${w.amount}x ${w.id}`,`${w.amount}x ${A(w.id)?.name??window.__TD(w.id)}`)).join(", ")'],
  ['assets/index-DyCo0gY8.js',
   'i.boostSkill?i.boostSkill:window.__T("all skills","全部技能")',
   'i.boostSkill?window.__TD(i.boostSkill):window.__T("all skills","全部技能")'],
  ['assets/index-_slAfgWJ.js',
   '`${window.__T("Sold ","售出 ")}${e.quantity}x ${e.resourceId}`',
   'window.__T(`Sold ${e.quantity}x ${e.resourceId}`,`售出 ${e.quantity}x ${Ke(e.resourceId)?.name??window.__TD(e.resourceId)}`)'],
  // Wiki page: half-translated templates and untranslated reputation tiers
  ['assets/WikiSystemsTab-CyWr2Axd.js',
   'opens:t?`${window.__T("Explore ","探索 ")}${t.name} fully`:window.__T("Always open","始终开放")',
   'opens:t?window.__T(`Explore ${t.name} fully`,`完全探索 ${t.name}`):window.__T("Always open","始终开放")'],
  ['assets/WikiSystemsTab-CyWr2Axd.js',
   '`${window.__T("With a ","携 ")}${r.weaponAffinity??"class"}${window.__T(" equipped: "," 已装备：")}${l.join(", ")}.`',
   'window.__T(`With a ${r.weaponAffinity??"class"} equipped: ${l.join(", ")}.`,`携带 ${window.__TD(r.weaponAffinity??"class")} 时：${l.join("、")}。`)'],
  ['assets/WikiSystemsTab-CyWr2Axd.js',
   '` (${it(h.reward.bonusId,h.reward.bonusValue)} per purchase)`',
   'window.__T(` (${it(h.reward.bonusId,h.reward.bonusValue)} per purchase)`,`（每次购买 ${it(h.reward.bonusId,h.reward.bonusValue)}）`)'],
  ['assets/wikiFormatters-56-eJdT5.js',
   'function p(e){return e.charAt(0).toUpperCase()+e.slice(1)}',
   'function p(e){return window.__TD(e.charAt(0).toUpperCase()+e.slice(1))}'],
  ['assets/wikiSearch-D1h1Qt0V.js',
   'children:s.subCategory',
   'children:window.__TD(s.subCategory)'],
  ['assets/CharacterPanel-B5FqV4Xh.js',
   'children:x.sourceSkill',
   'children:window.__TD(x.sourceSkill)']
];
for (const [rel, from, to] of LEAK_PATCHES) {
  const p = path.join(DIST, rel);
  let src = fs.readFileSync(p, 'utf8');
  const c = src.split(from).length - 1;
  if (c < 1) throw new Error(`Leak patch anchor missing in ${rel}: ${from}`);
  src = patchAll(src, from, to);
  fs.writeFileSync(p, src);
}

// gX() skill-tree bonus formatter: every case was a raw English template literal.
const GX_PATCHES = [
  ['return`+${t}% Action Speed`;', 'return`+${t}% 动作速度`;'],
  ['return`+${t}% Global Action Speed`;', 'return`+${t}% 全局动作速度`;'],
  ['return`+${t}% XP Gain`;', 'return`+${t}% 经验获取`;'],
  ['return`+${t}% Resource Gain`;', 'return`+${t}% 资源获取`;'],
  ['return`+${t}% Mastery XP`;', 'return`+${t}% 精通经验`;'],
  ['return`${t}% chance for double resources`;', 'return`${t}% 概率双倍资源`;'],
  ['return`${t}% chance to preserve inputs`;', 'return`${t}% 概率保留原料`;'],
  ['return`-${t}% Damage Taken`;', 'return`-${t}% 承受伤害`;'],
  ['return`${t}% Lifesteal`;', 'return`${t}% 生命偷取`;'],
  ['return`-${t}% Stamina Cost`;', 'return`-${t}% 体力消耗`;'],
  ['return`+${t}% Rest Speed`;', 'return`+${t}% 休息速度`;'],
  ['return`+${t}% Stamina Regen`;', 'return`+${t}% 体力恢复`;'],
  ['return`+${Math.floor(e.value*lr.skill_tree)}g per action`;', 'return`+${Math.floor(e.value*lr.skill_tree)} 金币/次行动`;'],
  ['return`+${t}% Fortune chance`;', 'return`+${t}% 幸运概率`;'],
  ['return`+${t}% Presence Removed per Op Kill`;', 'return`+${t}% 每次行动击杀移除存在感`;'],
  // w() camp bonus formatter and global bonus overview formatters
  ['return`-${r}% ${n} action time`;', 'return`-${r}% ${n} 行动时间`;'],
  ['return`+${r}% ${n} resource yield`;', 'return`+${r}% ${n} 资源产出`;'],
  ['return`+${r}% ${n} token yield`;', 'return`+${r}% ${n} 代币产出`;'],
  ['return`+${r}% XP gain (all skills)`;', 'return`+${r}% 经验获取（全技能）`;'],
  ['return`+${r}% bonus`;', 'return`+${r}% 加成`;'],
  ['return`+${(Rs.equipment.resourceGainBonus*100).toFixed(2)}% all resource gain`;', 'return`+${(Rs.equipment.resourceGainBonus*100).toFixed(2)}% 全部资源获取`;'],
  ['return`+${(Rs.enemy.xpGainBonus*100).toFixed(2)}% Combat XP`;', 'return`+${(Rs.enemy.xpGainBonus*100).toFixed(2)}% 战斗经验`;']
];
{
  const p = path.join(DIST, 'assets', 'index-_slAfgWJ.js');
  let src = fs.readFileSync(p, 'utf8');
  for (const [from, zh] of GX_PATCHES) {
    const enLit = from.slice(6, -1), zhLit = zh.slice(6, -1);
    const target = 'return' + enLit;
    const hits = src.split(target).length - 1;
    if (hits < 1) throw new Error('gX patch anchor missing: ' + from);
    src = src.split(target).join('return(window.__T(' + enLit + ',' + zhLit + '))');
  }
  fs.writeFileSync(p, src);
}

// Pass: wrap static prose segments inside template literals using template_segments.json.
// This systematically covers notification/quest/achievement/wiki templates whose trailing
// fragments were never standalone string literals and thus escaped the AST pass.
function skipExpr(src, pos) {
  let depth = 1, i = pos, n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "'" || c === '"') {
      const q = c; i++;
      while (i < n) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === '`') {
      i++;
      while (i < n) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === '`') { i++; break; }
        if (src[i] === '$' && src[i + 1] === '{') { i = skipExpr(src, i + 2); continue; }
        i++;
      }
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); i = j < 0 ? n : j; continue; }
    if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; continue; }
    if (c === '{') { depth++; i++; continue; }
    if (c === '}') { depth--; i++; if (depth === 0) return i; continue; }
    i++;
  }
  return i;
}

function wrapTemplateSegments(src, dict) {
  let out = '', i = 0, hits = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      out += src.slice(i, j); i = j; continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      const j = src.indexOf('\n', i); const end = j < 0 ? n : j;
      out += src.slice(i, end); i = end; continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const j = src.indexOf('*/', i + 2); const end = j < 0 ? n : j + 2;
      out += src.slice(i, end); i = end; continue;
    }
    if (c === '`') {
      let j = i + 1, start = j;
      const segs = [];
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '`') { segs.push({ start, end: j }); j++; break; }
        if (src[j] === '$' && src[j + 1] === '{') {
          segs.push({ start, end: j });
          j = skipExpr(src, j + 2);
          start = j;
          continue;
        }
        j++;
      }
      const before = src.slice(Math.max(0, i - 14), i);
      const after = src.slice(j, j + 6);
      if (before.includes('window.__T(') || /^\s*,`/.test(after)) {
        out += src.slice(i, j);
      } else {
        let cursor = i;
        for (const sg of segs) {
          out += src.slice(cursor, sg.start);
          const seg = src.slice(sg.start, sg.end);
          const cn = dict[seg];
          if (cn) {
            out += '${window.__T(' + JSON.stringify(seg) + ',' + JSON.stringify(cn) + ')}';
            hits++;
          } else out += seg;
          cursor = sg.end;
        }
        out += src.slice(cursor, j);
      }
      i = j; continue;
    }
    out += c; i++;
  }
  return { out, hits };
}

const SEG_FILE = path.join(ROOT, 'translations', 'template_segments.json');
let segHits = 0;
if (fs.existsSync(SEG_FILE)) {
  const segDict = JSON.parse(fs.readFileSync(SEG_FILE, 'utf8'));
  for (const p of jsFiles) {
    const src = fs.readFileSync(p, 'utf8');
    const { out, hits } = wrapTemplateSegments(src, segDict);
    if (hits) { fs.writeFileSync(p, out); segHits += hits; }
  }
}

// Inject language switch into Settings -> General (unique structural anchor)
const settingsFile = fs.readdirSync(path.join(DIST, 'assets')).find(f => /^SettingsModal-.*\.js$/.test(f));
if (!settingsFile) throw new Error('SettingsModal chunk not found');
const sp = path.join(DIST, 'assets', settingsFile);
let s = fs.readFileSync(sp, 'utf8');
const anchor = 'i==="general"&&e.jsxs("div",{className:"space-y-6",children:[';
const count = s.split(anchor).length - 1;
if (count !== 1) throw new Error(`Settings anchor count=${count}, expected 1`);
const switchJSX = 'e.jsxs("div",{children:[e.jsx("h3",{className:"text-lg font-bold mb-4",style:{color:"var(--text-primary)"},children:window.__T("Language","语言")}),e.jsxs("div",{className:"flex gap-2",children:[e.jsx("button",{onClick:()=>window.__CAELUMORA_I18N.setLang("zh"),className:"tinted-chip px-4 py-2 font-semibold",children:"简体中文"}),e.jsx("button",{onClick:()=>window.__CAELUMORA_I18N.setLang("en"),className:"tinted-chip px-4 py-2 font-semibold",children:"English"})]})]}),';
s = s.replace(anchor, anchor + switchJSX);
fs.writeFileSync(sp, s);

// Inject runtime script and localized title into index.html
const ip = path.join(DIST, 'index.html');
let html = fs.readFileSync(ip, 'utf8');
fs.copyFileSync(path.join(ROOT, 'tools', 'i18n-runtime.js'), path.join(DIST, 'i18n-runtime.js'));
// Content hash of all built assets: bump cache-busting query on every rebuild so
// browsers never reuse a stale bundle with the same filename.
const h = crypto.createHash('sha1');
for (const f of fs.readdirSync(path.join(DIST, 'assets')).sort()) {
  if (f.endsWith('.js') || f.endsWith('.css')) {
    h.update(f);
    h.update(fs.readFileSync(path.join(DIST, 'assets', f)));
  }
}
h.update(fs.readFileSync(path.join(ROOT, 'tools', 'i18n-runtime.js')));
const VER = h.digest('hex').slice(0, 8);
html = html.replace(/(\.\/assets\/[^"]+)\?v=[0-9a-f]+/g, '$1');
html = html.replace(/(src|href)="(\.\/assets\/[^"]+)"/g, `$1="$2?v=${VER}"`);
const headAnchor = '<head>';
if (html.split(headAnchor).length - 1 !== 1) throw new Error('head anchor count != 1');
html = html.replace(headAnchor, headAnchor + `\n  <script src="./i18n-runtime.js?v=${VER}"></script>`);
const titleAnchor = '<title>Caelumora</title>';
if (html.split(titleAnchor).length - 1 !== 1) throw new Error('title anchor count != 1');
html = html.replace(titleAnchor, '<title>苍穹晶境 — 魔法自天穹结晶之处</title>');
// Remove itch.io embed bridge: it redirects local/offline copies to itch.io/embed-hotlink
const bridge = '<script defer src="https://static.itch.io/htmlgame.js" type="text/javascript"></script>';
html = html.replace(bridge, '');
fs.writeFileSync(ip, html);

console.log(`Built dist/: ${translated} translated occurrences, ${extraHits} extra literal patches, ${segHits} template segment patches, ${skipped} untranslated candidates, ${byFile.size} JS files patched, language switch injected.`);
