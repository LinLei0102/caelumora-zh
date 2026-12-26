/* Caelumora 简体中文汉化运行时：双语选择器 + 设置面板语言切换 */
/* 单实例锁自愈：原版使用 origin 级、永久持有的 Web Lock「caelumora-save-owner」，
   同域其他页面或浏览器后台/睡眠标签残留的幽灵锁会让单标签玩家永远卡在锁屏。
   这里按路径隔离锁名，并在判定 follower 前用 BroadcastChannel 心跳确认真有活跃标签；
   无响应则视为幽灵锁并自动接管。 */
(function () {
  var ORIG = 'caelumora-save-owner';
  var locks = typeof navigator !== 'undefined' && navigator.locks;
  if (!locks || typeof locks.request !== 'function') return;
  try {
    var scoped = ORIG + ':' + location.pathname;
    var channelName = 'caelumora-lock-probe:' + location.pathname;
    var token = Math.random().toString(36).slice(2) + '-' + Date.now();
    var peers = Object.create(null);
    var ch = null;

    function prune() {
      var now = Date.now();
      for (var k in peers) if (now - peers[k] > 4000) delete peers[k];
    }
    function ping() {
      if (!ch) return;
      try { ch.postMessage({ type: 'ping', id: token }); } catch (e) {}
      prune();
    }
    function ensureChannel() {
      if (ch || typeof BroadcastChannel === 'undefined') return;
      try {
        ch = new BroadcastChannel(channelName);
        ch.onmessage = function (e) {
          var d = e.data;
          if (!d || !d.id || d.id === token) return;
          peers[d.id] = Date.now();
          if (d.type === 'ping') {
            try { ch.postMessage({ type: 'pong', id: token }); } catch (err) {}
          }
        };
        ping();
        setInterval(ping, 1200);
      } catch (e) { ch = null; }
    }
    function hasLivePeer() {
      ensureChannel();
      ping();
      return new Promise(function (resolve) {
        setTimeout(function () {
          prune();
          resolve(Object.keys(peers).length > 0);
        }, 300);
      });
    }
    function takeover(cb) {
      var name = scoped + ':takeover:' + Date.now() + ':' + Math.random().toString(36).slice(2, 6);
      origRequest(name, { ifAvailable: true }, function (lock) {
        cb(lock || null);
      }).catch(function () { cb(null); });
    }

    var origRequest = locks.request.bind(locks);
    Object.defineProperty(locks, 'request', {
      configurable: true,
      writable: true,
      value: function (name, options, callback) {
        if (name !== ORIG) return origRequest(name, options, callback);
        var cb = typeof options === 'function' ? options : callback;
        var opts = typeof options === 'function' ? undefined : options;
        if (opts && opts.ifAvailable) {
          return origRequest(scoped, { ifAvailable: true }, function (lock) {
            if (lock) { cb(lock); return; }
            hasLivePeer().then(function (live) {
              if (live) cb(null);
              else takeover(cb);
            });
          }).catch(function () { cb(null); });
        }
        // Follower waiting for promotion: never deadlock on a ghost lock.
        var settled = false;
        var guard = setTimeout(function () {
          if (settled) return;
          hasLivePeer().then(function (live) {
            if (settled || live) return;
            settled = true;
            takeover(cb);
          });
        }, 2200);
        return origRequest(scoped, opts, function (lock) {
          if (settled) return;
          settled = true;
          clearTimeout(guard);
          cb(lock);
        }).catch(function (err) {
          clearTimeout(guard);
          throw err;
        });
      }
    });
  } catch (e) {
    // If patching is unsupported, leave the native lock manager untouched.
  }
})();
(function () {
  var KEY = 'caelumora_lang';
  function getLang() {
    try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'zh'; }
    catch (e) { return 'zh'; }
  }
  function setLang(lang) {
    try { localStorage.setItem(KEY, lang === 'en' ? 'en' : 'zh'); } catch (e) {}
    location.reload();
  }
  window.__T = function (en, zh) {
    return getLang() === 'en' ? en : zh;
  };
  // Dynamic enum labels that are data-driven (skill names, specialties, etc.)
  var DYN = {
    'combat': '战斗', 'agility': '敏捷', 'mining': '采矿', 'woodcutting': '伐木',
    'fishing': '钓鱼', 'crafting': '制作', 'smithing': '锻造', 'cooking': '烹饪',
    'fletching': '制箭', 'construction': '建造', 'enchanting': '附魔',
    'jewelry': '珠宝', 'exploration': '探索',
    'speed': '速度', 'xp': '经验', 'resources': '资源', 'gold': '金币',
    'stamina': '体力', 'mastery': '精通', 'slots': '槽位',
    'easy': '简单', 'medium': '中等', 'hard': '困难',
    'normal': '普通', 'hardcore': '硬核', 'insano': '疯狂',
    'calm': '平静', 'discontent': '不满', 'friction': '摩擦', 'open conflict': '公开冲突',
    'bronze': '青铜', 'silver': '白银', 'gold': '黄金', 'platinum': '铂金', 'diamond': '钻石',
    'skills': '技能', 'mastery': '精通', 'equipment': '装备', 'progression': '成长进度',
    'combat': '战斗', 'production': '生产', 'special': '特殊',
    'boosts': '强化', 'upgrades': '升级',
    // Equipment slot labels generated from camelCase keys
    'helmet': '头盔', 'body': '躯体', 'main hand': '主手', 'off hand': '副手',
    'off-hand': '副手', 'legs': '腿部', 'boots': '靴子', 'gloves': '手套',
    'ring': '戒指', 'ring 2': '戒指 2', 'ring2': '戒指 2', 'necklace': '项链',
    'amulet': '护符', 'belt': '腰带',
    // Skill-tree / settlement node states shown in aria-labels
    'unlocked': '已解锁', 'available': '可解锁', 'locked': '未解锁',
    'prestige locked': '转生后解锁', 'exclusive blocked': '互斥锁定',
    'not here': '不在此处', 'build': '建造', 'completion': '通关',
    // Item IDs occasionally surfaced in quest / requirement labels
    'explorer_boots': '探险靴', 'carving_knife': '雕刻刀', 'combat_sword': '训练剑',
    'anvil_hammer': '铁砧锤', 'frying_pan': '煎锅', 'enchanting_gloves': '附魔手套',
    'fishing_rod': '钓竿', 'cooking_apron': '烹饪围裙', 'wooden_shield': '木盾',
    // Reputation tiers and areas
    'hostile': '敌对', 'stranger': '陌生', 'known': '知名', 'trusted': '信任',
    'honored': '尊敬', 'exalted': '崇圣',
    // Weapon affinity styles shown in wiki class descriptions
    'sword': '剑', 'dagger': '匕首', 'staff': '法杖', 'class': '通用',
    // Item sub-categories shown in wiki search results
    'logs': '原木', 'ore': '矿石', 'fish': '鱼类', 'misc': '杂项', 'tokens': '代币',
    'bars': '金属锭', 'food': '食物', 'ranged': '远程', 'crafted': '成品',
    'enchanted': '附魔', 'gems': '宝石', 'melee': '近战', 'magic': '魔法',
    'armor': '护甲', 'weapons': '武器', 'tools': '工具', 'resources': '资源',
    'consumables': '消耗品', 'materials': '材料', 'jewelry': '珠宝',
    'home': '家园', 'coastal': '海岸', 'forest': '森林', 'mountain': '山脉',
    'desert': '沙漠', 'caverns': '洞窟', 'arcane': '奥术'
  };
  window.__TD = function (v) {
    if (getLang() !== 'zh' || typeof v !== 'string') return v;
    return Object.prototype.hasOwnProperty.call(DYN, v.toLowerCase()) ? DYN[v.toLowerCase()] : v;
  };
  // Saved games can freeze English quest titles/descriptions generated before
  // localization. __TL translates those frozen strings at display time only.
  var TERMS = {
    'the merchants': '商队', 'merchants': '商队',
    'the iron vanguard': '铁卫先锋', 'iron vanguard': '铁卫先锋',
    'the black market': '黑市', 'black market': '黑市',
    'normal logs': '普通原木', 'raw shrimp': '生虾', 'stone': '石块',
    'woodcutting': '伐木', 'mining': '采矿', 'fishing': '钓鱼', 'combat': '战斗',
    'agility': '敏捷', 'crafting': '制作', 'smithing': '锻造', 'cooking': '烹饪',
    'fletching': '制箭', 'construction': '建造', 'enchanting': '附魔',
    'jewelry': '珠宝', 'exploration': '探索',
    'coastal': '海岸', 'home': '家园', 'forest': '森林', 'mountain': '山脉',
    'desert': '沙漠', 'caverns': '洞窟', 'arcane': '奥术',
    'known': '知名', 'trusted': '信任'
  };
  function localizeTerm(s) {
    var k = String(s || '').trim().toLowerCase();
    return TERMS[k] || DYN[k] || s;
  }
  var SENTENCES = [
    [/^Deliver (\d+) (.+?) to (.+?)\.$/i, function (m) { return '向' + localizeTerm(m[3]) + '交付 ' + m[1] + ' 份' + localizeTerm(m[2]) + '。'; }],
    [/^Travel to a remote location and complete tasks for (.+?)\.$/i, function (m) { return '前往偏远地点为' + localizeTerm(m[1]) + '完成任务。'; }],
    [/^(.+?) Supply Run: (.+)$/i, function (m) { return localizeTerm(m[1]) + ' 补给任务：' + localizeTerm(m[2]); }],
    [/^(.+?) Training: (.+)$/i, function (m) { return localizeTerm(m[1]) + ' 训练：' + localizeTerm(m[2]); }],
    [/^(.+?) Bounty: (.+)$/i, function (m) { return localizeTerm(m[1]) + ' 悬赏：' + localizeTerm(m[2]); }],
    [/^(.+?) Expedition$/i, function (m) { return localizeTerm(m[1]) + ' 远征'; }],
    [/^交付 (\d+) (.+)$/, function (m) { return '交付 ' + m[1] + ' ' + localizeTerm(m[2]); }],
    [/^完成 (\d+) (.+?) actions$/i, function (m) { return '完成 ' + m[1] + ' 次' + localizeTerm(m[2]) + '行动'; }],
    [/^前往 (\w+)$/, function (m) { return '前往 ' + localizeTerm(m[1]); }],
    [/^(\w+): (.+)$/, function (m) {
      var t = localizeTerm(m[1]);
      return t === m[1] ? m[0] : t + '：' + m[2];
    }]
  ];
  window.__TL = function (s) {
    if (getLang() !== 'zh' || typeof s !== 'string') return s;
    for (var i = 0; i < SENTENCES.length; i++) {
      var m = SENTENCES[i][0].exec(s);
      if (m) return SENTENCES[i][1](m);
    }
    return s;
  };
  // Fallback for servers that serve .svg with a non-standard MIME (e.g. Python 3.13
  // http.server sends "image/svg", which Chromium refuses to render). Fetch the SVG
  // regardless of Content-Type and re-attach as a data URI so icons always show.
  // Covers both <img src="...svg"> and SVG <image href="...svg"> (action-stage tool
  // icons such as the chopping axe, which do NOT fire HTMLImageElement error events).
  var svgCache = {};
  function svgDataUri(src) {
    if (svgCache[src]) return Promise.resolve(svgCache[src]);
    return fetch(src).then(function (r) { return r.text(); }).then(function (txt) {
      if (txt.indexOf('<svg') < 0) return null;
      var uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(txt);
      svgCache[src] = uri;
      return uri;
    }).catch(function () { return null; });
  }
  function fixHtmlImg(el) {
    var src = el.getAttribute('src') || '';
    if (!/\.svg(?:[?#]|$)/i.test(src) || el.getAttribute('data-svg-fallback')) return;
    el.setAttribute('data-svg-fallback', '1');
    svgDataUri(src).then(function (uri) { if (uri) el.src = uri; });
  }
  function fixSvgImage(el) {
    if (el.getAttribute('data-svg-fallback')) return;
    var href = el.getAttribute('href') || el.getAttribute('xlink:href') || '';
    if (!/\.svg(?:[?#]|$)/i.test(href) || /^(?:data:|https?:)/i.test(href)) return;
    el.setAttribute('data-svg-fallback', '1');
    svgDataUri(href).then(function (uri) {
      if (!uri) return;
      el.setAttribute('href', uri);
      el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', uri);
    });
  }
  function scanSvgImages(root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll('image');
    for (var i = 0; i < list.length; i++) fixSvgImage(list[i]);
  }
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG') fixHtmlImg(t);
    else if (t && t.tagName && t.tagName.toLowerCase() === 'image') fixSvgImage(t);
  }, true);
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName && n.tagName.toLowerCase() === 'image') fixSvgImage(n);
          if (n.tagName === 'IMG') fixHtmlImg(n);
          if (n.querySelectorAll) {
            scanSvgImages(n);
            var imgs = n.querySelectorAll('img');
            for (var k = 0; k < imgs.length; k++) fixHtmlImg(imgs[k]);
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  scanSvgImages(document);
  setInterval(function () { scanSvgImages(document); }, 3000);
  function applyTitle() {
    var zh = getLang() !== 'en';
    document.title = zh ? '苍穹晶境 — 魔法自天穹结晶之处' : 'Caelumora';
    var meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute('content', zh
        ? '苍穹晶境：魔法自天穹结晶的增量放置 RPG。13 门技能、阵营战争与转生系统。'
        : 'Caelumora: an incremental idle RPG where magic crystallizes from the sky. Level 13 skills, faction warfare, and a prestige system.');
    }
  }
  applyTitle();
  window.__CAELUMORA_I18N = { getLang: getLang, setLang: setLang, key: KEY };
})();
