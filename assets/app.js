// GEEK ARSENAL 控制台前端。经典脚本（非 ES module），保证 file:// 直接打开也能运行。
// 依赖 assets/data.js 声明的全局：SITE TABS STATUS_ORDER STATUS DEVICES HISTORY TOPO_SEED
// 布局：分区栏 / 清单 / 检视器 三栏；窄屏（<980px）退化为页面滚动 + 全屏检视层。
(function () {
  'use strict';

  // ---------- 工具 ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const icon = (name, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const pad2 = n => String(n).padStart(2, '0');
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // localStorage / History 在 Safari 隐私模式、部分 file:// 环境下会抛异常，统一兜底。
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 忽略 */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* 忽略 */ } }
  };
  const nav = (url, push) => {
    try { history[push ? 'pushState' : 'replaceState'](null, '', url); } catch (e) { /* 受限环境下不影响功能 */ }
  };

  const TAB_ICON = { rigs: 'desktop', laptops: 'laptop', mobile: 'phone', topology: 'topology', history: 'timeline', spares: 'box', peripherals: 'mouse' };
  const SPEC_ORDER = {
    laptops: ['CPU', 'RAM/ROM', '屏幕', '显卡', '机身'],
    mobile: ['CPU', 'RAM/ROM', '屏幕', '摄像头', '重量', '其他']
  };
  const TOPO_KEY = 'ga.topo.v8';
  const THEMES = [
    { id: 'ember', name: '熔岩', a: '#ff8a3d', b: '#ffc46b', bg: '#0d0b09', scheme: 'dark' },
    { id: 'acid', name: '酸性', a: '#c6f432', b: '#5eead4', bg: '#08090a', scheme: 'dark' },
    { id: 'aurora', name: '极光', a: '#a78bfa', b: '#f472b6', bg: '#0a0a16', scheme: 'dark' },
    { id: 'graphite', name: '石墨', a: '#7dd3fc', b: '#c4b5fd', bg: '#0b0d13', scheme: 'dark' },
    { id: 'paper', name: '图纸', a: '#c2410c', b: '#0369a1', bg: '#f4f1ea', scheme: 'light' }
  ];
  const tabOf = id => TABS.find(t => t.id === id);
  const isListTab = id => !!tabOf(id) && !tabOf(id).special;
  const hasItems = id => isListTab(id) || id === 'history';
  // 窄屏：检视器变为全屏覆盖层，不自动选中
  const FLOW = matchMedia('(max-width: 979px)');

  // mode: list 清单 + 检视器 / full 全规格平铺。sel：每个分区各自记住选中项。listQ：当前分区内快速筛选词。
  const state = { tab: 'rigs', status: 'all', mode: 'list', sel: {}, q: '', listQ: '' };

  // ---------- 数据派生 ----------
  // 编年史：从 "[Period 9] 2026.10 - 至今 (…)" 里解析出起止年份，供时间轴与检视器使用
  const ERAS = HISTORY.map((h, i) => {
    const m = /^\[Period\s*(\d+)\]\s*(.*)$/.exec(h.period) || [null, String(HISTORY.length - i), h.period];
    const rest = m[2];
    const nums = (rest.match(/(?:19|20)\d{2}(?:\.\d{1,2})?/g) || []).map(s => {
      const [y, mo] = s.split('.');
      return { text: s, v: +y + (mo ? (+mo - 1) / 12 : 0) };
    });
    const now = new Date();
    const open = /至今/.test(rest);
    const a = nums[0] ? nums[0].v : SITE.since;
    let b = open ? now.getFullYear() + now.getMonth() / 12 : (nums[1] ? nums[1].v : a + 1);
    if (b <= a) b = a + .25;
    const paren = (/[（(]([^）)]+)[）)]/.exec(rest) || [])[1] || '';
    const bare = rest.replace(/[（(][^）)]*[）)]/g, '').replace(/(?:19|20)\d{2}(?:\.\d{1,2})?|至今|[-–~]/g, '').trim();
    const note = [bare, paren].filter(Boolean).join(' · ');
    const spanY = Math.max(0.1, b - a);
    const spanText = open
      ? (spanY >= 1 ? `已持续 ${spanY.toFixed(1)} 年` : `已持续 ${Math.max(1, Math.round(spanY * 12))} 个月`)
      : (spanY >= 1 ? `跨度约 ${spanY % 1 < 0.08 ? Math.round(spanY) : spanY.toFixed(1)} 年` : `跨度约 ${Math.max(1, Math.round(spanY * 12))} 个月`);
    return {
      kind: 'era', id: 'p' + m[1], tab: 'history', p: +m[1], h, a, b, open, spanText,
      from: nums[0] ? nums[0].text : '', to: open ? '至今' : (nums[1] ? nums[1].text : ''), note,
      accent: h.color || 'slate'
    };
  });
  const BY_ID = new Map();
  DEVICES.forEach(d => BY_ID.set(d.id, d));
  ERAS.forEach(e => BY_ID.set(e.id, e));
  const DEV_TO_TOPO = new Map();
  TOPO_SEED.nodes.forEach(n => { if (n.dev) DEV_TO_TOPO.set(n.dev, n.id); });
  const BY_TAB = {};
  TABS.forEach(t => { BY_TAB[t.id] = t.id === 'history' ? ERAS : DEVICES.filter(d => d.tab === t.id); });
  // 序号：设备在所属分区里的位置（01、02…），编年史用 P9、P8…
  const NUM = new Map();
  Object.keys(BY_TAB).forEach(k => BY_TAB[k].forEach((d, i) => NUM.set(d.id, d.kind === 'era' ? 'P' + d.p : pad2(i + 1))));
  const accentOf = d => d.kind === 'era' ? d.accent : (d.accent || (d.status === 'dead' ? 'rose' : d.status === 'sold' ? 'amber' : 'slate'));
  const stLabel = s => (STATUS[s] || STATUS.vault).label;
  function specsOf(d) {
    const order = SPEC_ORDER[d.tab];
    if (!order) return d.specs || [];
    const m = new Map((d.specs || []).map(([k, v]) => [k, v]));
    return order.map(k => [k, m.has(k) ? m.get(k) : '—']);
  }
  const specText = v => Array.isArray(v) ? v.join('\n') : String(v == null ? '' : v);
  // 复制用纯文本
  function plainOf(d) {
    if (d.kind === 'era') return [d.h.period, d.h.tag, d.h.title, '', ...d.h.body].join('\n');
    return [
      d.title, d.sub, `${stLabel(d.status)} · ${d.flag || ''} · ${d.badge || ''}`, '',
      ...specsOf(d).map(([k, v]) => Array.isArray(v) ? `${k}:\n${v.map(x => '  - ' + x).join('\n')}` : `${k}: ${v}`),
      '', [d.footL, d.footR].filter(Boolean).join(' / ')
    ].filter(x => x != null).join('\n').trim();
  }
  const titleOf = d => d.kind === 'era' ? d.h.title : d.title;
  const shortLabelOf = d => {
    if (d.kind === 'era') return `P${d.p} · ${d.from}–${d.to}`;
    const s = d.title.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    return s.length > 26 ? s.slice(0, 25) + '…' : s;
  };

  // ---------- 路由：#tab、#tab?d=条目id、#tab?q=搜索词（打开命令面板） ----------
  function parseHash() {
    let raw = location.hash.replace(/^#/, '');
    try { raw = decodeURIComponent(raw); } catch (e) { /* 保留原文 */ }
    const i = raw.indexOf('?');
    const tabPart = i < 0 ? raw : raw.slice(0, i);
    let q = '', d = null;
    try {
      const p = new URLSearchParams(i < 0 ? '' : raw.slice(i + 1));
      q = (p.get('q') || '').trim();
      d = p.get('d');
    } catch (e) { /* 非法查询串按空处理 */ }
    const item = d && BY_ID.get(d);
    return { tab: tabOf(tabPart) ? tabPart : null, q, d: item ? d : null };
  }
  // 窄屏且未打开检视层时，URL 里不带 d
  function persist(push) {
    store.set('ga.tab', state.tab);
    const id = state.sel[state.tab];
    const withD = id && hasItems(state.tab) && state.mode !== 'full' && (!FLOW.matches || isOpen());
    nav('#' + state.tab + (withD ? '?d=' + encodeURIComponent(id) : ''), push);
  }

  // ---------- 文本渲染与双向关联 ----------
  // 规格值里的数字+单位加粗，并自动将跨设备引用（如 NODE-01、MOBILE-01、iPhone SE 3 等）渲染为可点击内链
  const XREF_MAP = new Map([
    ['NODE-01', 'node-01'], ['NODE-02', 'node-02'], ['NODE-03', 'node-03'], ['NODE-04', 'node-04'],
    ['Node 01', 'node-01'], ['Node 02', 'node-02'], ['Node 03', 'node-03'], ['Node 04', 'node-04'],
    ['MOBILE-01', 'mobile-01'], ['MOBILE-02', 'mobile-02'],
    ['MSI GT73EVR 7RD Titan', 'msi-gt73evr-7rd'], ['MSI GT73EVR', 'msi-gt73evr-7rd'],
    ['神舟战神 ZX6-CU5DA', 'zx6-cu5da'], ['神舟 ZX6-CU5DA', 'zx6-cu5da'], ['战神 ZX6-CU5DA', 'zx6-cu5da'], ['ZX6-CU5DA', 'zx6-cu5da'],
    ['攀升 暴风龙 S2', 'ipason-s2-14-0'], ['暴风龙 S2', 'ipason-s2-14-0'],
    ['DELL Latitude 7410 2-in-1', 'dell-latitude-7410'], ['Latitude 7410', 'dell-latitude-7410'],
    ['Acer Chromebook Spin 13', 'acer-chromebook-spin'], ['Acer Spin 13', 'acer-chromebook-spin'],
    ['HP Elite Dragonfly 13.5', 'mobile-01'], ['HP Elite Dragonfly', 'mobile-01'], ['HP Dragonfly', 'mobile-01'],
    ['玄派 玄智星墨影', 'mobile-02'], ['玄智星墨影', 'mobile-02'],
    ['OPPO Find X9 Pro 5G', 'oppo-find-x9'], ['Find X9 Pro', 'oppo-find-x9'],
    ['Apple iPhone SE (第3代 · A2595 · 64GB)', 'iphone-se-3'], ['Apple iPhone SE (第3代 · 美版 64GB)', 'iphone-se-3'], ['iPhone SE (第 3 代)', 'iphone-se-3'], ['iPhone SE 3', 'iphone-se-3'], ['iPhone SE3', 'iphone-se-3'],
    ['nubia Z60S Pro', 'nubia-z60s-pro'], ['Z60S Pro', 'nubia-z60s-pro'],
    ['LG G7 ThinQ', 'lg-g7-thinq'], ['LG G7', 'lg-g7-thinq'], ['G7 Quad DAC', 'lg-g7-thinq'],
    ['铨兴 酷芯客 P300', 'node-02'], ['铨兴 P300', 'node-02'],
    ['Micron 2450 256GB', 'node-04'], ['Micron 2450', 'node-04'],
    ['Toshiba XG3 THNSN5128GPU7', 'toshiba-xg3-128gb'], ['Toshiba THNSN5128GPU7', 'toshiba-xg3-128gb'], ['THNSN5128GPU7', 'toshiba-xg3-128gb'], ['Toshiba 128G', 'toshiba-xg3-128gb'],
    ['蜗牛星际', 'star-snail-4-bay'],
    ['Quadro P400', 'quadro-p400-2gb'],
    ['蓝宝石 R7 240', 'sapphire-radeon-r7'], ['R7 240', 'sapphire-radeon-r7'],
    ['RX 6600', 'radeon-rx-6600'],
    ['WD10EZEX-08WN4A0', 'wd10ezex-wd-blue'], ['WD10EZEX', 'wd10ezex-wd-blue'],
    ['WD5000AAKX-001CA0', 'wd5000aakx-wd-blue'], ['WD5000AAKX', 'wd5000aakx-wd-blue'],
    ['航嘉 JUMPER 750', 'huntkey-jumper-750'], ['JUMPER 750', 'huntkey-jumper-750'], ['航嘉 750W', 'huntkey-jumper-750'],
    ['B450M-HDV R1.0', 'am4-5700x-b450m-hdv'], ['Ryzen 7 5700X', 'am4-5700x-b450m-hdv'], ['R7 5700X', 'am4-5700x-b450m-hdv'],
    ['Ryzen 5 2600', 'ryzen-5-2600'], ['R5 2600', 'ryzen-5-2600'],
    ['E5-2686 v4', 'xeon-e5-2686-v4'], ['2686 v4', 'xeon-e5-2686-v4'],
    ['E5-2666 v3', 'xeon-e5-2666-v3'], ['2666 v3', 'xeon-e5-2666-v3'],
    ['科脑 X99-D3M4', 'x99-d3m4'], ['X99-D3M4', 'x99-d3m4'],
    ['联想 G41', 'g41-oem'], ['Q6600', 'core-2-quad'], ['E7500', 'core-2-duo'], ['E3200', 'celeron-e3200'],
    ['3dfx Voodoo', 'pentium-ii-3dfx']
  ]);
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const XREF_ALT = [...XREF_MAP.keys()].sort((a, b) => b.length - a.length).map(k => {
    const pre = /^[A-Za-z0-9]/.test(k) ? '(?<![A-Za-z0-9-])' : '';
    const suf = /[A-Za-z0-9]$/.test(k) ? '(?![A-Za-z0-9-])' : '';
    return pre + escRe(k) + suf;
  }).join('|');
  const XREF_RE = new RegExp(`(${XREF_ALT})`, 'g');
  const NUM_SRC = '\\d+(?:\\.\\d+)?\\s?(?:GT\\/s|MT\\/s|GB\\/s|MB\\/s|Gbps|Gb\\/s|GbE|Mbit\\/s|TFLOPS|TOPS|CUDA|RPM|GHz|MHz|kHz|mAh|TBW|TB|GB|Gb|MB|KB|Wh|nits?|MP|PPI|DPI|IPS|fps|nm|mm|µm|ms|Hz|kg|dBV\\/Pa|dBi|dB|Vrms|gf|CUs?|EUs?|W|V|g|Ω|层|核|线程|相)(?![A-Za-z])';
  const TOKEN_RE = new RegExp(`(${XREF_ALT})|(${NUM_SRC})`, 'g');

  // 自动推导反向关联图谱：设备 ↔ 设备 / 编年史
  const RELATED = new Map();
  const addRel = (a, b) => {
    if (!a || !b || a === b || !BY_ID.has(a) || !BY_ID.has(b)) return;
    if (!RELATED.has(a)) RELATED.set(a, new Set());
    RELATED.get(a).add(b);
  };
  (function buildRelations() {
    const scan = (selfId, texts) => {
      const joined = texts.filter(Boolean).join(' ');
      XREF_RE.lastIndex = 0;
      let m;
      while ((m = XREF_RE.exec(joined))) {
        const tid = XREF_MAP.get(m[1]);
        if (tid && tid !== selfId) {
          addRel(selfId, tid);
          addRel(tid, selfId);
        }
      }
    };
    DEVICES.forEach(d => scan(d.id, [d.sub, d.footL, d.footR, ...(d.specs || []).map(([, v]) => specText(v))]));
    ERAS.forEach(e => scan(e.id, [e.h.title, ...e.h.body]));
  })();
  function relatedOf(id) {
    const set = RELATED.get(id);
    if (!set || !set.size) return [];
    const items = [...set].map(x => BY_ID.get(x)).filter(Boolean);
    return items.sort((a, b) => {
      if (a.kind === 'era' && b.kind !== 'era') return 1;
      if (a.kind !== 'era' && b.kind === 'era') return -1;
      if (a.kind === 'era' && b.kind === 'era') return b.p - a.p;
      return 0;
    });
  }

  function em(s, selfId) {
    const raw = String(s == null ? '' : s);
    let out = '', last = 0;
    raw.replace(TOKEN_RE, (m, xref, num, at) => {
      out += esc(raw.slice(last, at));
      const tid = xref && XREF_MAP.get(xref);
      const target = tid && tid !== selfId && BY_ID.get(tid);
      if (target) out += `<button type="button" class="xref" data-xref="${esc(tid)}" title="跳转到档案：${esc(titleOf(target))}">${esc(m)}</button>`;
      else if (num) out += `<b>${esc(m)}</b>`;
      else out += esc(m);
      last = at + m.length;
      return m;
    });
    return out + esc(raw.slice(last));
  }
  // 高亮搜索词（命令面板与区内筛选共用）
  function hlWith(s, query) {
    const raw = String(s == null ? '' : s);
    const toks = (query || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return esc(raw);
    const re = new RegExp('(' + toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
    return raw.split(re).map((part, i) => i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)).join('');
  }
  const hl = s => hlWith(s, state.q);

  // ---------- 系统读数（全部由数据推导，可点击直达分区） ----------
  function kpis() {
    const act = DEVICES.filter(d => d.status === 'active');
    const sum = k => act.reduce((s, d) => s + (+d[k] || 0), 0);
    const lo = Math.floor(Math.min(...ERAS.map(e => e.a), SITE.since));
    const hi = Math.max(Math.floor(Math.max(...ERAS.map(e => e.b))), new Date().getFullYear());
    const coreDevs = act.filter(d => d.cores);
    const stoDevs = act.filter(d => d.storageGB);
    const vramDevs = act.filter(d => d.vramGB);
    return [
      {
        label: '现役计算核心', value: sum('cores'), dec: 0, unit: 'CORES', c: 'var(--pri)',
        hint: `${coreDevs.length} 台节点 / 笔电`, tab: 'rigs',
        tip: coreDevs.map(d => `${shortLabelOf(d)}: ${d.cores}C`).join('\n')
      },
      {
        label: '在线 / 近线存储', value: sum('storageGB') / 1000, dec: 1, unit: 'TB', c: 'var(--green)',
        hint: `${stoDevs.length} 台节点标称合计`, tab: 'rigs',
        tip: stoDevs.map(d => `${shortLabelOf(d)}: ${(d.storageGB / 1000).toFixed(2)}TB`).join('\n')
      },
      {
        label: '现役独显显存', value: sum('vramGB'), dec: 0, unit: 'GB', c: 'var(--pri-2)',
        hint: `${vramDevs.length} 张独显`, tab: 'rigs',
        tip: vramDevs.map(d => `${shortLabelOf(d)}: ${d.vramGB}GB`).join('\n')
      },
      {
        label: '装机跨度', value: hi - lo, dec: 0, unit: 'YEARS', c: 'var(--amber)',
        hint: `${lo} – ${hi}`, tab: 'history',
        tip: `点击直达 ${ERAS.length} 个时期编年史（${lo} – ${hi}）`
      }
    ];
  }
  function renderSys() {
    const list = kpis();
    const host = $('#sys');
    host.innerHTML = `<div class="sys__label"><span>SYSTEM</span><span>ONLINE</span></div><div class="kpis">${list.map((k, i) => `<button type="button" class="kpi" data-kpi-tab="${k.tab}" style="--c:${k.c}" title="${esc(k.tip)}">
      <div class="kpi__val"><span data-kpi="${i}">${k.value.toFixed(k.dec)}</span><span class="kpi__unit">${k.unit}</span></div>
      <div class="kpi__label">${esc(k.label)}</div><div class="kpi__hint">${esc(k.hint)}</div></button>`).join('')}</div>`;
    if (reduceMotion()) return;
    // 首屏数字从 0 缓动到目标值
    const els = list.map((k, i) => [k, host.querySelector(`[data-kpi="${i}"]`)]);
    const t0 = performance.now(), dur = 900;
    const tick = now => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      els.forEach(([k, el]) => { el.textContent = (k.value * e).toFixed(k.dec); });
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ---------- 分区栏 / 状态栏 ----------
  const TOPO_OK_IDS = new Set(TOPO_SEED.nodes.map(n => n.id));
  function topoMeta() {
    try {
      const raw = JSON.parse(store.get(TOPO_KEY) || 'null');
      if (raw && Array.isArray(raw.nodes) && Array.isArray(raw.links)) {
        const savedIds = new Set(raw.nodes.filter(p => p && TOPO_OK_IDS.has(p.id) && Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => p.id));
        const links = raw.links.filter(l => l && TOPO_OK_IDS.has(l.a) && TOPO_OK_IDS.has(l.b) && l.a !== l.b);
        if (links.length) {
          let extra = 0;
          TOPO_SEED.links.forEach(sl => {
            if ((!savedIds.has(sl.a) || !savedIds.has(sl.b)) && !links.some(x => x.a === sl.a && x.b === sl.b)) extra++;
          });
          return { custom: true, linkCount: links.length + extra };
        }
        return { custom: true, linkCount: TOPO_SEED.links.length };
      }
    } catch (e) { /* 忽略 */ }
    return { custom: false, linkCount: TOPO_SEED.links.length };
  }
  const distOf = list => STATUS_ORDER.map(s => [s, list.filter(d => d.status === s).length]).filter(([, n]) => n);
  function renderSectors() {
    const tm = topoMeta();
    $('#sectors').innerHTML = `<div class="sectors__label"><span>SECTORS</span><span>${pad2(TABS.length)}</span></div>` + TABS.map(t => {
      const items = BY_TAB[t.id];
      const on = state.tab === t.id;
      let n = '', extra = '';
      if (isListTab(t.id)) {
        n = pad2(items.length);
        extra = `<span class="sector__bar" aria-hidden="true">${distOf(items).map(([s, c]) => `<i data-st="${s}" style="flex:${c}"></i>`).join('')}</span>`;
      } else if (t.id === 'topology') {
        extra = `<span class="sector__note" id="sectorTopoNote">${TOPO_SEED.nodes.length} 节点 · ${tm.linkCount} 链路</span>`;
      } else {
        n = pad2(items.length);
        extra = `<span class="sector__note">${Math.floor(Math.min(...ERAS.map(e => e.a)))} → 至今</span>`;
      }
      return `<button type="button" class="sector" data-tab="${t.id}" aria-current="${on ? 'page' : 'false'}" title="${esc(t.label)}（按 ${t.idx.replace(/^0/, '')}）">
        <span class="sector__idx">${t.idx}</span><span class="sector__name">${icon(TAB_ICON[t.id] || 'box')}<span>${esc(t.name)}</span></span><span class="sector__n">${n}</span>${extra}</button>`;
    }).join('');
  }
  function renderStatus() {
    const segs = distOf(DEVICES).map(([s, n]) => {
      const pressed = isListTab(state.tab) && state.status === s;
      return `<button type="button" class="status__seg" data-st-jump="${s}" data-st="${s}" aria-pressed="${pressed}" title="点击筛选「${esc(stLabel(s))}」设备"><i class="led"></i>${esc(stLabel(s))} ${n}</button>`;
    }).join('');
    const canMode = hasItems(state.tab);
    const fullOn = canMode && state.mode === 'full';
    const modeLabel = state.mode === 'full' ? '清单' : (state.tab === 'history' ? '全文' : '全规格');
    $('#status').innerHTML = `<span class="status__seg status__on" data-st="active"><i class="led"></i>LINK OK</span>
      <span class="status__seg">${DEVICES.length} DEVICES · ${ERAS.length} ERAS</span>${segs}
      <span class="status__keys"><button type="button" id="statusSearch"><kbd>Ctrl K</kbd>搜索</button><span><kbd>1-7</kbd>分区</span><span><kbd>J</kbd><kbd>K</kbd>上下</span>${canMode ? `<button type="button" id="statusMode" aria-pressed="${fullOn}"><kbd>E</kbd>${modeLabel}</button>` : ''}<button type="button" id="statusTheme"><kbd>T</kbd>配色</button></span>`;
  }
  function tickClock() {
    if (document.hidden) return;
    const el = $('#clock');
    const d = new Date();
    el.textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  // ---------- 全文索引（命令面板与区内筛选共用） ----------
  const HAY = new WeakMap();
  function hay(d) {
    let h = HAY.get(d);
    if (h === undefined) {
      const tb = tabOf(d.tab);
      h = (d.kind === 'era'
        ? [d.id, d.h.period, d.h.tag, d.h.title, ...d.h.body]
        : [d.id, d.title, d.sub, d.badge, d.flag, d.tags, d.footL, d.footR, d.group, stLabel(d.status), tb && tb.name, tb && tb.label, ...(d.specs || []).map(([k, v]) => k + ' ' + specText(v))]
      ).join(' ').toLowerCase();
      HAY.set(d, h);
    }
    return h;
  }
  const hit = (text, toks) => toks.every(t => text.includes(t));

  // ---------- 清单 ----------
  const visible = () => {
    const all = BY_TAB[state.tab] || [];
    let out = state.tab === 'history' || state.status === 'all' ? all : all.filter(d => d.status === state.status);
    const toks = state.listQ.toLowerCase().split(/\s+/).filter(Boolean);
    if (toks.length) out = out.filter(d => hit(hay(d), toks));
    return out;
  };
  const rowHTML = d => {
    const on = state.sel[state.tab] === d.id;
    const q = state.listQ;
    if (d.kind === 'era') {
      return `<button type="button" class="row" data-pick="${d.id}" data-ac="${accentOf(d)}" aria-current="${on}">
        <span class="row__n">${NUM.get(d.id)}</span><span class="row__body">
        <span class="row__period">${esc(d.from)} – ${esc(d.to)}</span>
        <span class="row__title">${hlWith(d.h.title, q)}</span>
        <span class="row__badge">${hlWith(d.h.tag, q)}</span></span></button>`;
    }
    return `<button type="button" class="row" data-pick="${esc(d.id)}" data-ac="${accentOf(d)}" data-st="${d.status}" aria-current="${on}">
      <span class="row__n">${NUM.get(d.id)}</span><span class="row__body">
      <span class="row__badge">${hlWith(d.badge || '', q)}</span>
      <span class="row__title">${hlWith(d.title, q)}</span>
      <span class="row__meta"><i class="led"></i><span>${esc(stLabel(d.status))}${d.flag ? ' · ' + hlWith(d.flag, q) : ''}</span></span></span></button>`;
  };
  // 相邻同 group 的条目合并成一组，保持数据原始顺序
  function grouped(list, fn) {
    const groups = [];
    list.forEach(d => {
      const g = d.group || '';
      const last = groups[groups.length - 1];
      if (last && last.name === g) last.items.push(d); else groups.push({ name: g, items: [d] });
    });
    if (groups.length < 2 || !groups.some(g => g.name)) return list.map(fn).join('');
    return groups.map(g => `<div class="group-hd">${esc(g.name || '其他')} · ${g.items.length}</div>${g.items.map(fn).join('')}`).join('');
  }
  const emptyHTML = msg => `<div class="empty">${icon('search')}${esc(msg)}</div>`;

  // 编年史时间轴：按起止年份等比铺开，短时期保底最小宽度以便悬停与点击
  function trackHTML() {
    const lo = Math.floor(Math.min(...ERAS.map(e => e.a))), hi = Math.max(...ERAS.map(e => e.b));
    const numPct = v => (v - lo) / (hi - lo) * 100;
    const ticks = [lo];
    for (let y = Math.ceil((lo + 1) / 5) * 5; y < hi - 2; y += 5) ticks.push(y);
    const segs = ERAS.slice().reverse().map(e => {
      const a = numPct(e.a), w = Math.max(2.2, numPct(e.b) - a), l = Math.max(0, Math.min(a, 100 - w));
      return `<button type="button" class="seg" data-pick="${e.id}" data-ac="${accentOf(e)}" aria-current="${state.sel.history === e.id}"
        style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%" title="P${e.p} · ${esc(e.from)} – ${esc(e.to)}（${esc(e.spanText)}）" aria-label="Period ${e.p}：${esc(e.from)} 至 ${esc(e.to)}"></button>`;
    }).join('');
    return `<div class="track"><span class="track__line"></span>${segs}${ticks.map(y => `<span class="track__tick" style="left:${numPct(y).toFixed(2)}%">${y}</span>`).join('')}<span class="track__tick end" style="left:100%">NOW</span></div>`;
  }

  function listCountText() {
    const all = BY_TAB[state.tab];
    const shown = visible().length;
    if (state.tab === 'history') {
      return state.listQ ? `匹配 ${shown} / ${all.length} 个时期` : `${all.length} 个时期 · ${ERAS[ERAS.length - 1].from} – 至今`;
    }
    return (state.status === 'all' && !state.listQ) ? `${all.length} 台` : `显示 ${shown} / ${all.length} 台`;
  }

  function listHeadHTML() {
    const t = tabOf(state.tab);
    const all = BY_TAB[state.tab];
    const full = state.mode === 'full';
    const seg = `<div class="seg-ctl" role="group" aria-label="视图">
      <button type="button" data-mode="list" aria-pressed="${!full}" title="清单 + 检视器（E 切换）">${icon('rows')}<span class="seg-ctl__t">清单</span></button>
      <button type="button" data-mode="full" aria-pressed="${full}" title="一键展开全部${state.tab === 'history' ? '时期全文' : '规格'}（E 切换）">${icon('doc')}<span class="seg-ctl__t">${state.tab === 'history' ? '全文' : '全规格'}</span></button></div>`;
    let extra = '';
    if (state.tab === 'history') {
      extra = trackHTML();
    } else {
      const dist = distOf(all);
      extra = `<div class="dist" aria-hidden="true">${dist.map(([s, n]) => `<i data-st="${s}" style="flex:${n}" title="${esc(stLabel(s))} ${n}"></i>`).join('')}</div>`;
      if (dist.length > 1) {
        const chips = [['all', '全部', all.length], ...dist.map(([s, n]) => [s, stLabel(s), n])];
        extra += `<div class="chips" role="group" aria-label="按状态筛选">${chips.map(([id, label, n]) => `<button type="button" class="chip" data-filter="${id}" data-st="${id}" aria-pressed="${state.status === id}">
          ${id === 'all' ? '' : '<i class="led"></i>'}${esc(label)}<span class="chip__n">${n}</span></button>`).join('')}</div>`;
      }
    }
    const filterBox = all.length > 4 ? `<div class="list__filter">
      ${icon('search')}
      <input type="text" id="listFilter" value="${esc(state.listQ)}" placeholder="筛选本区型号、芯片、参数…" autocomplete="off" spellcheck="false" aria-label="在${esc(t.label)}内筛选">
      <button type="button" class="list__filter-clr" id="listFilterClr"${state.listQ ? '' : ' hidden'} title="清空筛选" aria-label="清空筛选">${icon('x')}</button>
    </div>` : '';
    return `<div class="list__hd"><div class="list__top"><div><div class="list__idx">SECTOR ${t.idx} / ${pad2(TABS.length)}</div>
      <h2 class="list__title">${esc(t.label)}</h2><div class="list__count" id="listCount">${esc(listCountText())}</div></div>${seg}</div>${extra}${filterBox}</div>`;
  }

  // ---------- 档案（检视器与全规格模式共用） ----------
  const specVal = (v, selfId) => Array.isArray(v) ? `<ol>${v.map(i => `<li>${em(i, selfId)}</li>`).join('')}</ol>` : em(v, selfId);
  const actsHTML = d => `<span class="dossier__acts">
    ${d && DEV_TO_TOPO.has(d.id) ? `<button type="button" class="ibtn" data-act="topo" title="在拓扑图中定位" aria-label="在拓扑图中定位">${icon('topology')}</button>` : ''}
    <button type="button" class="ibtn" data-act="inspect" title="在检视器中打开" aria-label="在检视器中打开">${icon('rows')}</button>
    <button type="button" class="ibtn" data-act="link" title="复制链接" aria-label="复制链接">${icon('link')}</button>
    <button type="button" class="ibtn" data-act="specs" title="复制全文" aria-label="复制全文">${icon('copy')}</button></span>`;

  function relatedHTML(d) {
    const rels = relatedOf(d.id);
    if (!rels.length) return '';
    return `<div class="sheet-hd">${d.kind === 'era' ? 'MENTIONED DEVICES' : 'RELATED ARCHIVE'}<span>${rels.length} 条关联</span></div>
      <div class="rel-chips">${rels.map(r => `<button type="button" class="rel-chip" data-xref="${esc(r.id)}" data-st="${r.status || 'vault'}" title="跳转：${esc(titleOf(r))}">
        ${icon(r.kind === 'era' ? 'timeline' : (TAB_ICON[r.tab] || 'box'))}<span>${esc(shortLabelOf(r))}</span></button>`).join('')}</div>`;
  }

  function dossierHTML(d, inStack) {
    const H = inStack ? 'h3' : 'h2';
    const tid = inStack ? '' : ' id="inspTitle"';
    const t = tabOf(d.tab);
    if (d.kind === 'era') {
      return `<article class="dossier" data-id="${d.id}" data-ac="${accentOf(d)}">
        <span class="dossier__wm" aria-hidden="true">${NUM.get(d.id)}</span>
        <div class="dossier__tags"><span class="tag tag--ac">PERIOD ${d.p}</span><span class="tag">${esc(d.h.tag)}</span><span class="tag">${esc(d.spanText)}</span>${inStack ? actsHTML(d) : ''}</div>
        <div class="era-range">${esc(d.from)} <em>→</em> ${esc(d.to)}</div>
        ${d.note ? `<p class="era-note">${esc(d.note)}</p>` : ''}
        <${H} class="era-title"${tid}>${esc(d.h.title)}</${H}>
        <div class="era-body">${d.h.body.map(p => `<p>${em(p, d.id)}</p>`).join('')}</div>
        ${inStack ? '' : relatedHTML(d)}
      </article>`;
    }
    const specs = specsOf(d);
    const notes = [['看点', d.footL], ['备注', d.footR]].filter(([, v]) => v);
    return `<article class="dossier" data-id="${esc(d.id)}" data-ac="${accentOf(d)}">
      <span class="dossier__wm" aria-hidden="true">${NUM.get(d.id)}</span>
      <div class="dossier__tags"><span class="tag tag--st" data-st="${d.status}"><i class="led"></i>${esc(stLabel(d.status))}</span>
        ${d.flag ? `<span class="tag tag--ac">${esc(d.flag)}</span>` : ''}${d.badge ? `<span class="tag">${esc(d.badge)}</span>` : ''}${inStack ? actsHTML(d) : ''}</div>
      <${H} class="dossier__title"${tid}>${esc(d.title)}</${H}>
      ${d.sub ? `<p class="dossier__sub">${em(d.sub, d.id)}</p>` : ''}
      <div class="sheet-hd">SPEC SHEET<span>${specs.length} 项</span></div>
      <dl class="specsheet">${specs.map(([k, v], idx) => `<dt>${esc(k)}</dt><dd><div class="spec-val">${specVal(v, d.id)}</div>${v && v !== '—' ? `<button type="button" class="spec-cp" data-cp-spec="${idx}" title="复制「${esc(k)}」参数" aria-label="复制${esc(k)}参数">${icon('copy')}</button>` : ''}</dd>`).join('')}</dl>
      ${notes.length ? `<div class="callouts">${notes.map(([k, v]) => `<p class="callout"><small>${k}</small>${em(v, d.id)}</p>`).join('')}</div>` : ''}
      ${inStack ? '' : relatedHTML(d)}
      <div class="dossier__meta"><span>${esc(t ? t.label : '')}</span>${d.group ? `<span>${esc(d.group)}</span>` : ''}<span>ID ${esc(d.id)}</span></div>
    </article>`;
  }

  // ---------- 舞台 ----------
  const stage = $('#stage');
  let topoOff = null;
  const isOpen = () => { const p = $('#insp'); return !!(p && p.classList.contains('open')); };
  // 当前选中项：没有或被筛掉时，宽屏自动落到第一项，窄屏保持空
  function ensureSel() {
    const list = visible();
    const cur = state.sel[state.tab];
    if (cur && list.some(d => d.id === cur)) return cur;
    state.sel[state.tab] = FLOW.matches ? null : (list[0] ? list[0].id : null);
    return state.sel[state.tab];
  }
  // 局部更新清单内容（用于区内筛选输入时保持输入框焦点）
  function renderListBody() {
    const list = visible();
    const lc = $('#listCount');
    if (lc) lc.textContent = listCountText();
    const clr = $('#listFilterClr');
    if (clr) clr.hidden = !state.listQ;
    if (state.mode === 'full') {
      const stack = $('.stack', stage);
      if (stack) stack.innerHTML = list.length ? grouped(list, d => dossierHTML(d, true)) : emptyHTML('没有匹配的条目');
      return;
    }
    ensureSel();
    const rows = $('#rows');
    if (rows) rows.innerHTML = list.length ? grouped(list, rowHTML) : emptyHTML('没有匹配的条目');
    renderInspector(false);
    persist(false);
  }
  function renderStage() {
    if (topoOff) topoOff();
    document.body.classList.remove('lock');
    const t = tabOf(state.tab);
    if (state.tab === 'topology') {
      stage.className = 'stage stage--full';
      stage.innerHTML = topologyHTML();
      bindTopology();
      return;
    }
    const list = visible();
    if (state.mode === 'full') {
      stage.className = 'stage stage--full';
      stage.innerHTML = `<section class="pane list" aria-label="${esc(t.label)}">${listHeadHTML()}
        <div class="pane__body"><div class="stack">${list.length ? grouped(list, d => dossierHTML(d, true)) : emptyHTML('没有匹配的条目')}</div></div></section>`;
      return;
    }
    ensureSel();
    stage.className = 'stage';
    stage.innerHTML = `<section class="pane list" aria-label="${esc(t.label)}">${listHeadHTML()}
        <div class="pane__body" id="rows">${list.length ? grouped(list, rowHTML) : emptyHTML('没有匹配的条目')}</div></section>
      <section class="pane insp" id="insp" role="region" aria-label="检视器"></section>`;
    renderInspector(false);
    const on = $('.row[aria-current="true"]', stage);
    if (on && !FLOW.matches) on.scrollIntoView({ block: 'nearest' });
  }
  function renderInspector(animate) {
    const host = $('#insp');
    if (!host) return;
    const id = state.sel[state.tab];
    const d = id && BY_ID.get(id);
    const list = visible();
    const i = d ? list.findIndex(x => x.id === d.id) : -1;
    const t = tabOf(state.tab);
    host.dataset.ac = d ? accentOf(d) : 'slate';
    const bar = `<div class="insp__bar">
      <button type="button" class="ibtn insp__back" data-act="close" aria-label="返回清单">${icon('back')}</button>
      <span class="insp__crumb">${d ? `<b>${esc(NUM.get(d.id))}</b> / ${pad2(list.length)} · ${esc(t.name)}` : 'INSPECTOR'}</span>
      <button type="button" class="ibtn" data-act="prev" aria-label="上一项" title="上一项（K）"${i > 0 ? '' : ' disabled'}>${icon('prev')}</button>
      <button type="button" class="ibtn" data-act="next" aria-label="下一项" title="下一项（J）"${i >= 0 && i < list.length - 1 ? '' : ' disabled'}>${icon('next')}</button>
      ${d && DEV_TO_TOPO.has(d.id) ? `<button type="button" class="ibtn" data-act="topo" title="在拓扑图中定位该节点">${icon('topology')}<span class="ibtn__t">拓扑定位</span></button>` : ''}
      ${d ? `<button type="button" class="ibtn ibtn--pri" data-act="link" title="复制本条链接">${icon('link')}<span class="ibtn__t">复制链接</span></button>
      <button type="button" class="ibtn" data-act="specs" title="复制${d.kind === 'era' ? '全文' : '全部规格'}">${icon('copy')}<span class="ibtn__t">${d.kind === 'era' ? '复制全文' : '复制规格'}</span></button>` : ''}
    </div>`;
    const body = d ? dossierHTML(d, false) : emptyHTML(list.length ? '在左侧清单中选择一项' : '没有匹配的条目');
    host.innerHTML = `${bar}<div class="pane__body insp__body">${body}</div><div class="insp__scan" aria-hidden="true"></div>`;
    if (animate && !reduceMotion()) {
      const scan = $('.insp__scan', host), b = $('.insp__body', host);
      scan.classList.add('on'); b.classList.add('fresh');
      setTimeout(() => { scan.classList.remove('on'); b.classList.remove('fresh'); }, 900);
    }
  }
  // 只更新选中态与检视器，不重绘清单（保留清单滚动位置）；全规格模式下定位到对应卡片
  function select(id, opts = {}) {
    const d = BY_ID.get(id);
    if (!d || d.tab !== state.tab) return;
    state.sel[state.tab] = id;
    stage.querySelectorAll('[data-pick]').forEach(el => el.setAttribute('aria-current', String(el.dataset.pick === id)));
    if (state.mode === 'full') {
      const card = $(`.dossier[data-id="${CSS.escape(id)}"]`, stage);
      if (card && opts.scroll !== false) {
        card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
        card.classList.remove('ping-card');
        void card.offsetWidth;
        card.classList.add('ping-card');
      }
      persist(false);
      return;
    }
    renderInspector(true);
    const row = $(`.row[data-pick="${CSS.escape(id)}"]`, stage);
    if (row && opts.scroll !== false) row.scrollIntoView({ block: 'nearest' });
    if (opts.focus && row) row.focus({ preventScroll: true });
    if (FLOW.matches && opts.open) openOverlay();
    persist(false);
  }
  // ---------- 窄屏检视层 ----------
  let overlayFrom = null;
  function openOverlay() {
    const p = $('#insp');
    if (!p || isOpen()) return;
    overlayFrom = document.activeElement;
    p.classList.add('open');
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-modal', 'true');
    p.setAttribute('aria-labelledby', 'inspTitle');
    document.body.classList.add('lock');
    requestAnimationFrame(() => { const b = $('.insp__back', p); if (b) b.focus({ preventScroll: true }); });
  }
  function closeOverlay(restore = true) {
    const p = $('#insp');
    if (!p || !isOpen()) return;
    p.classList.remove('open');
    p.setAttribute('role', 'region');
    p.removeAttribute('aria-modal');
    p.removeAttribute('aria-labelledby');
    document.body.classList.remove('lock');
    persist(false);
    if (!restore) return;
    const row = $(`.row[data-pick="${CSS.escape(state.sel[state.tab] || '')}"]`, stage);
    const back = row || (overlayFrom && document.contains(overlayFrom) ? overlayFrom : stage);
    back.focus({ preventScroll: true });
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  // ---------- 切换 ----------
  function setTab(id, opts = {}) {
    if (!tabOf(id) || id === state.tab) return;
    const fromSectors = document.activeElement && document.activeElement.closest('#sectors');
    state.tab = id;
    state.status = 'all';
    state.listQ = '';
    const draw = () => {
      renderSectors(); renderStatus(); renderStage();
      if (fromSectors) { const b = $(`.sector[data-tab="${id}"]`); if (b) b.focus(); }
      persist(opts.push !== false);
    };
    if (opts.animate !== false && document.startViewTransition && !reduceMotion() && !FLOW.matches) document.startViewTransition(draw);
    else draw();
    if (FLOW.matches) window.scrollTo(0, 0);
  }
  // 跳到某一条：命令面板 / 深链 / 关联芯片用
  function go(tab, id) {
    if (state.tab !== tab) setTab(tab, { animate: false });
    if (!id) return;
    const d = BY_ID.get(id);
    if (!d) return;
    let redraw = false;
    if (d.kind !== 'era' && state.status !== 'all' && d.status !== state.status) { state.status = 'all'; redraw = true; }
    if (state.listQ) { state.listQ = ''; redraw = true; }
    if (state.mode === 'full') { state.mode = 'list'; store.set('ga.mode', 'list'); redraw = true; }
    if (redraw) { state.sel[tab] = id; renderStage(); renderStatus(); }
    select(id, { open: true, focus: true });
  }
  function setMode(m, announce = true) {
    if (!hasItems(state.tab)) return;
    const next = m || (state.mode === 'full' ? 'list' : 'full');
    if (next === state.mode) return;
    const inSeg = document.activeElement && document.activeElement.closest('.seg-ctl');
    state.mode = next;
    store.set('ga.mode', next);
    renderStage();
    renderStatus();
    if (inSeg) { const b = $(`[data-mode="${next}"]`, stage); if (b) b.focus(); }
    persist(false);
    if (announce) toast(next === 'full' ? (state.tab === 'history' ? '已展开全部时期全文' : '已展开全部规格') : '清单视图');
  }
  function move(delta) {
    const list = visible();
    if (!list.length) return;
    const i = list.findIndex(d => d.id === state.sel[state.tab]);
    const n = i < 0 ? 0 : Math.min(list.length - 1, Math.max(0, i + delta));
    if (n === i) return;
    const rowFocused = document.activeElement && document.activeElement.matches('.row');
    select(list[n].id, { focus: rowFocused && !isOpen() });
  }
  let pendingPing = null;
  function focusTopoNode(devId) {
    const nodeId = DEV_TO_TOPO.get(devId);
    if (!nodeId) return;
    pendingPing = nodeId;
    if (state.tab !== 'topology') setTab('topology', { animate: false });
    else renderStage();
  }
  function act(name, el) {
    const host = el && el.closest('.dossier[data-id]');
    const d = BY_ID.get(host ? host.dataset.id : state.sel[state.tab]);
    if (name === 'prev') return move(-1);
    if (name === 'next') return move(1);
    if (name === 'close') return closeOverlay();
    if (!d) return;
    if (name === 'topo') return focusTopoNode(d.id);
    if (name === 'inspect') return go(d.tab, d.id);
    if (name === 'link') copy(location.href.split('#')[0] + `#${d.tab}?d=${encodeURIComponent(d.id)}`, '链接已复制');
    if (name === 'specs') copy(plainOf(d), d.kind === 'era' ? '全文已复制' : '规格已复制');
  }

  // ---------- 配色主题 ----------
  function applyTheme(id, announce) {
    const t = THEMES.find(x => x.id === id) || THEMES[0];
    document.documentElement.dataset.theme = t.id;
    store.set('ga.theme', t.id);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t.bg);
    const scheme = document.querySelector('meta[name="color-scheme"]');
    if (scheme) scheme.setAttribute('content', t.scheme || 'dark');
    $('#themes').querySelectorAll('[data-theme-id]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeId === t.id)));
    const cyc = $('#themeCycle');
    if (cyc) {
      cyc.style.setProperty('--a', t.a);
      cyc.style.setProperty('--b', t.b);
      cyc.setAttribute('title', `配色：${t.name}（点击切换）`);
      cyc.setAttribute('aria-label', `当前配色：${t.name}，点击切换下一个配色`);
    }
    if (announce) toast(`配色：${t.name}`);
  }
  function renderThemes() {
    $('#themes').innerHTML = THEMES.map(t => `<button type="button" class="theme-dot" data-theme-id="${t.id}" style="--a:${t.a};--b:${t.b}" aria-pressed="false" title="配色：${t.name}（T 切换）" aria-label="切换配色：${t.name}"></button>`).join('');
  }
  const cycleTheme = () => {
    const cur = THEMES.findIndex(t => t.id === document.documentElement.dataset.theme);
    applyTheme(THEMES[(cur + 1) % THEMES.length].id, true);
  };

  // ---------- 拓扑编辑器 ----------
  const LINK_KIND = { wan: '上行', lan: '有线 1G', wifi: '无线', data: '数据', idle: '闲置', user: '自定义' };
  const LINK_C = { wan: 'var(--amber)', lan: 'var(--sky)', wifi: 'var(--violet)', data: 'var(--green)', idle: 'var(--ink-4)', user: 'var(--rose)' };
  const NODE_AC = { sky: 'sky', green: 'green', violet: 'violet', amber: 'amber', rose: 'rose', slate: 'slate' };

  function resetTopology(goIfAway) {
    const prev = store.get(TOPO_KEY);
    store.del(TOPO_KEY);
    renderSectors();
    if (state.tab === 'topology') renderStage();
    else if (goIfAway) go('topology');
    if (prev) {
      toast('已恢复默认拓扑', {
        action: {
          label: '撤回',
          run: () => {
            store.set(TOPO_KEY, prev);
            renderSectors();
            if (state.tab === 'topology') renderStage();
            toast('已还原自定义拓扑');
          }
        },
        duration: 4200
      });
    } else {
      toast('当前已是默认拓扑');
    }
  }

  function topologyHTML() {
    const t = tabOf('topology');
    const defV = matchMedia('(max-width: 767px)').matches ? 'list' : 'canvas';
    const tm = topoMeta();
    const lg = (k, label, dash) => `<button type="button" class="lg-btn" data-lg-kind="${k}" aria-pressed="false" title="点击按「${label}」高亮或筛选链路"><i class="${dash ? 'dash' : ''}" style="--c:${LINK_C[k]}"></i>${label}</button>`;
    return `<section class="pane topo" id="topoPane" data-topo-view="${defV}" aria-label="${esc(t.label)}">
      <div class="topo__hd"><div><div class="list__idx">SECTOR ${t.idx} / ${pad2(TABS.length)} · <span id="topoStats">${TOPO_SEED.nodes.length} 节点 · ${tm.linkCount} 链路</span></div>
        <h2 class="list__title">${esc(t.label)}</h2>
        <p class="topo__desc">T7 OpenWrt 做主 · 8 口交换机下联台式 · AX5400 供手机笔电（含 iPhone SE 3）· T7 中继与 Pawbo 暂闲置<span class="topo-hint"> · 拖节点 / 拉线 / 点线拆线 / 双击节点看档案</span></p></div>
        <div class="legend">${lg('wan', '上行')}${lg('lan', '有线 1G')}${lg('wifi', '无线', 1)}${lg('idle', '闲置', 1)}${lg('user', '手拉')}
          <div class="seg-ctl topo-zoom-ctl" role="group" aria-label="画布缩放">
            <button type="button" data-zoom="out" title="缩小" aria-label="缩小画布">${icon('minus')}</button>
            <button type="button" data-zoom="reset" id="topoZoomLbl" title="恢复 100%">100%</button>
            <button type="button" data-zoom="in" title="放大" aria-label="放大画布">${icon('plus')}</button>
            <button type="button" data-zoom="fit" title="缩放适配当前窗口" aria-label="适配窗口">${icon('fit')}</button>
          </div>
          <div class="seg-ctl topo-view-ctl" role="group" aria-label="拓扑视图">
            <button type="button" data-topo-v="canvas" aria-pressed="${defV === 'canvas'}">${icon('topology')}<span>画布</span></button>
            <button type="button" data-topo-v="list" aria-pressed="${defV === 'list'}">${icon('rows')}<span>链路表</span></button>
          </div>
          <button type="button" class="ibtn${tm.custom ? ' ibtn--pri' : ''}" id="topoReset" style="border-color:var(--line-2)" title="恢复默认节点位置与链路">${icon('reset')}<span>重置</span></button></div>
      </div>
      <div class="topo-list" id="topoList" role="list" aria-label="网络连接关系"></div>
      <div class="topo-stage" id="topoStage"><div class="topo-wrap" id="topoWrap"><div class="topo-canvas" id="topoCanvas">
        <div class="topo-mark">全屋千兆 · 1GbE</div>
        <svg class="wires" id="topoWires"></svg><div id="topoNodes"></div>
      </div></div></div></section>`;
  }

  function bindTopology() {
    const pane = $('#topoPane'), stageEl = $('#topoStage'), wrap = $('#topoWrap'), canvas = $('#topoCanvas'), svg = $('#topoWires'), box = $('#topoNodes'), list = $('#topoList'), resetBtn = $('#topoReset');
    if (!canvas) return;
    const seed = () => ({ nodes: TOPO_SEED.nodes.map(n => Object.assign({}, n)), links: TOPO_SEED.links.map(l => Object.assign({}, l)) });
    let model = seed();
    try {
      const raw = JSON.parse(store.get(TOPO_KEY) || 'null');
      if (raw && Array.isArray(raw.nodes) && Array.isArray(raw.links)) {
        const savedIds = new Set();
        raw.nodes.forEach(p => {
          const n = model.nodes.find(x => x.id === p.id);
          if (n && Number.isFinite(p.x) && Number.isFinite(p.y)) { n.x = p.x; n.y = p.y; savedIds.add(n.id); }
        });
        const ok = new Set(model.nodes.map(n => n.id));
        const links = raw.links.filter(l => l && ok.has(l.a) && ok.has(l.b) && l.a !== l.b);
        if (links.length) {
          model.links = links.map(l => ({ a: l.a, b: l.b, kind: LINK_KIND[l.kind] ? l.kind : 'user' }));
          // 新版本新增的节点自动补回种子默认连线，避免旧缓存丢线
          TOPO_SEED.links.forEach(sl => {
            if ((!savedIds.has(sl.a) || !savedIds.has(sl.b)) && !model.links.some(x => x.a === sl.a && x.b === sl.b)) {
              model.links.push(Object.assign({}, sl));
            }
          });
        }
      }
    } catch (e) { model = seed(); }
    const save = () => {
      store.set(TOPO_KEY, JSON.stringify({ nodes: model.nodes.map(n => ({ id: n.id, x: n.x, y: n.y })), links: model.links }));
      if (resetBtn) resetBtn.classList.add('ibtn--pri');
    };
    const NAMES = new Map(model.nodes.map(n => [n.id, n.title]));
    const DEVS = new Map(model.nodes.filter(n => n.dev && BY_ID.has(n.dev)).map(n => [n.id, n.dev]));
    const nameOf = id => NAMES.get(id) || id;

    let zoom = 1;
    let activeKind = null;
    const undoStack = [];

    const BASE_W = 1220, BASE_H = 820;
    const applyZoom = z => {
      zoom = Math.max(0.55, Math.min(1.4, Math.round(z * 20) / 20));
      const w = Math.max(BASE_W, stageEl.clientWidth / zoom);
      const h = Math.max(BASE_H, stageEl.clientHeight / zoom);
      canvas.style.width = w.toFixed(0) + 'px';
      canvas.style.height = h.toFixed(0) + 'px';
      canvas.style.transform = zoom === 1 ? '' : `scale(${zoom})`;
      wrap.style.width = Math.round(w * zoom) + 'px';
      wrap.style.height = Math.round(h * zoom) + 'px';
      const lbl = $('#topoZoomLbl');
      if (lbl) lbl.textContent = Math.round(zoom * 100) + '%';
      drawSoon();
    };
    const fitZoom = () => {
      const sw = stageEl.clientWidth, sh = stageEl.clientHeight;
      if (!sw || !sh) return;
      const z = Math.min(1, (sw - 4) / BASE_W, (sh - 4) / BASE_H);
      applyZoom(z);
    };

    box.innerHTML = model.nodes.map(n => {
      const dev = n.dev && BY_ID.get(n.dev);
      return `<div class="node sz${n.sz || 3}${n.dim ? ' dim' : ''}${n.gig ? ' gig' : ''}${dev ? ' has-dev' : ''}" data-id="${esc(n.id)}"${dev ? ` data-dev="${esc(dev.id)}"` : ''} data-ac="${NODE_AC[n.accent] || 'slate'}" style="left:${(n.x * 100).toFixed(2)}%;top:${(n.y * 100).toFixed(2)}%">
        ${n.gig ? '<span class="gig">1G</span>' : ''}
        ${dev ? `<button type="button" class="node__go" data-go-dev="${esc(dev.id)}" title="查看设备档案：${esc(dev.title)}" aria-label="查看 ${esc(n.title)} 设备档案">${icon('arrow')}</button>` : ''}
        <div class="node__hd"><div class="node__t">${esc(n.title)}</div><div class="node__s">${esc(n.sub)}</div></div>
        <p class="node__n">${esc(n.note)}</p>
        <button type="button" class="port in" data-side="in" aria-label="${esc(n.title)} 输入端口"></button>
        <button type="button" class="port out" data-side="out" aria-label="${esc(n.title)} 输出端口"></button>
      </div>`;
    }).join('');
    const ports = new Map();
    const nodeEls = new Map();
    box.querySelectorAll('.node').forEach(el => {
      nodeEls.set(el.dataset.id, el);
      ports.set(el.dataset.id + ':in', $('.port.in', el));
      ports.set(el.dataset.id + ':out', $('.port.out', el));
    });
    const center = (el, base) => {
      const r = el.getBoundingClientRect();
      return { x: (r.left + r.width / 2 - base.left) / zoom, y: (r.top + r.height / 2 - base.top) / zoom };
    };
    const curve = (a, b, w) => {
      const dx = Math.max(44, Math.abs(b.x - a.x) * .42);
      const clampX = x => w ? Math.max(10, Math.min(w - 10, x)) : x;
      return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}C${clampX(a.x + dx).toFixed(1)} ${a.y.toFixed(1)},${clampX(b.x - dx).toFixed(1)} ${b.y.toFixed(1)},${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    };
    // 同列上下排布的节点（如互联网 → 主路由）走上下边沿直连，避免连线绕出画布左边界或斜穿卡片
    const wirePath = (idA, idB, base, w) => {
      const elA = nodeEls.get(idA), elB = nodeEls.get(idB);
      const pOut = ports.get(idA + ':out'), pIn = ports.get(idB + ':in');
      if (!elA || !elB || !pOut || !pIn) return '';
      const ra = elA.getBoundingClientRect(), rb = elB.getBoundingClientRect();
      if (ra.left < rb.right + 16 * zoom && rb.left < ra.right + 16 * zoom && Math.abs((rb.top + rb.height / 2) - (ra.top + ra.height / 2)) > 24 * zoom) {
        const down = rb.top >= ra.top;
        const ax = (ra.left + ra.width / 2 - base.left) / zoom, ay = ((down ? ra.bottom : ra.top) - base.top) / zoom;
        const bx = (rb.left + rb.width / 2 - base.left) / zoom, by = ((down ? rb.top : rb.bottom) - base.top) / zoom;
        const dy = Math.max(22, Math.abs(by - ay) * .4) * (down ? 1 : -1);
        return `M${ax.toFixed(1)} ${ay.toFixed(1)}C${ax.toFixed(1)} ${(ay + dy).toFixed(1)},${bx.toFixed(1)} ${(by - dy).toFixed(1)},${bx.toFixed(1)} ${by.toFixed(1)}`;
      }
      return curve(center(pOut, base), center(pIn, base), w);
    };
    let draft = null;
    function updateCounts() {
      const stats = $('#topoStats');
      if (stats) stats.textContent = `${model.nodes.length} 节点 · ${model.links.length} 链路`;
      const sec = $('#sectorTopoNote');
      if (sec) sec.textContent = `${model.nodes.length} 节点 · ${model.links.length} 链路`;
    }
    function applyKindFilter() {
      pane.querySelectorAll('[data-lg-kind]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lgKind === activeKind)));
      if (!activeKind) {
        clearTrace();
        drawList();
        return;
      }
      canvas.classList.add('trace');
      box.querySelectorAll('.node.hi').forEach(el => el.classList.remove('hi'));
      svg.querySelectorAll('.wire.hi').forEach(el => el.classList.remove('hi'));
      model.links.forEach((l, i) => {
        if (l.kind === activeKind) {
          const p = svg.querySelector(`.wire[data-i="${i}"]`);
          if (p) p.classList.add('hi');
          const na = nodeEls.get(l.a), nb = nodeEls.get(l.b);
          if (na) na.classList.add('hi');
          if (nb) nb.classList.add('hi');
        }
      });
      drawList();
    }
    function drawWires() {
      const w = canvas.offsetWidth, h = canvas.offsetHeight;
      if (!w || !h) return;
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      const base = canvas.getBoundingClientRect();
      svg.innerHTML = model.links.map((l, i) => {
        const d = wirePath(l.a, l.b, base, w);
        if (!d) return '';
        return `<g class="wire k-${l.kind}" data-i="${i}"><title>${esc(nameOf(l.a))} → ${esc(nameOf(l.b))}（${esc(LINK_KIND[l.kind] || '连接')}）· 点击拆线</title><path class="wire__hit" d="${d}"/><path class="wire__line" d="${d}"/></g>`;
      }).join('');
      if (draft) svg.appendChild(draft.el);
      if (activeKind) applyKindFilter();
    }
    const endLabel = id => {
      const devId = DEVS.get(id);
      return devId ? `<button type="button" class="link-row__dev" data-go-dev="${esc(devId)}" title="查看 ${esc(nameOf(id))} 档案">${esc(nameOf(id))}</button>` : `<b>${esc(nameOf(id))}</b>`;
    };
    function drawList() {
      const rows = model.links.map((l, i) => ({ l, i })).filter(({ l }) => !activeKind || l.kind === activeKind);
      list.innerHTML = rows.length ? rows.map(({ l, i }) => `<div class="link-row" role="listitem">
        <span class="link-row__dot" style="--c:${LINK_C[l.kind]}"></span>
        <span class="link-row__names">${endLabel(l.a)}${icon('arrow')}${endLabel(l.b)}</span>
        <span class="link-row__kind">${esc(LINK_KIND[l.kind] || '连接')}</span>
        <button type="button" class="icon-btn" data-cut="${i}" aria-label="拆除 ${esc(nameOf(l.a))} 到 ${esc(nameOf(l.b))} 的连接">${icon('unlink')}</button>
      </div>`).join('') : emptyHTML('当前类型下暂无链路');
    }
    const draw = () => { drawWires(); drawList(); updateCounts(); };
    let raf = 0;
    const drawSoon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawWires(); }); };
    const addLink = (a, b) => {
      if (!a || !b || a === b || model.links.some(l => l.a === a && l.b === b)) return false;
      model.links.push({ a, b, kind: 'user' });
      save(); draw(); toast('已连线');
      return true;
    };
    const undoCut = () => {
      const item = undoStack.pop();
      if (!item) return;
      if (!model.links.some(l => l.a === item.link.a && l.b === item.link.b)) {
        model.links.splice(Math.min(item.i, model.links.length), 0, item.link);
      }
      save(); draw(); toast('已撤销拆线');
    };
    const cut = i => {
      if (!Number.isInteger(i) || i < 0 || i >= model.links.length) return;
      const [removed] = model.links.splice(i, 1);
      undoStack.push({ i, link: removed });
      if (undoStack.length > 20) undoStack.shift();
      save(); draw();
      toast(`已拆线：${nameOf(removed.a)} → ${nameOf(removed.b)}`, { action: { label: '撤销', run: undoCut }, duration: 4000 });
    };
    const clearSrc = () => box.querySelectorAll('.port.src').forEach(p => p.classList.remove('src'));
    let lastTrace = '';
    const clearTrace = () => {
      lastTrace = '';
      canvas.classList.remove('trace');
      box.querySelectorAll('.node.hi').forEach(el => el.classList.remove('hi'));
      svg.querySelectorAll('.wire.hi').forEach(el => el.classList.remove('hi'));
    };
    canvas.addEventListener('mouseover', e => {
      if (drag || draft || activeKind) return;
      const node = e.target.closest('.node');
      const wire = !node && e.target.closest('.wire[data-i]');
      const key = node ? 'n:' + node.dataset.id : wire ? 'w:' + wire.dataset.i : '';
      if (key === lastTrace) return;
      if (!key) { clearTrace(); return; }
      clearTrace();
      lastTrace = key;
      canvas.classList.add('trace');
      if (node) {
        const id = node.dataset.id;
        node.classList.add('hi');
        model.links.forEach((l, i) => {
          if (l.a === id || l.b === id) {
            const p = svg.querySelector(`.wire[data-i="${i}"]`);
            if (p) p.classList.add('hi');
            const peer = nodeEls.get(l.a === id ? l.b : l.a);
            if (peer) peer.classList.add('hi');
          }
        });
      } else if (wire) {
        const l = model.links[+wire.dataset.i];
        wire.classList.add('hi');
        if (l) {
          const na = nodeEls.get(l.a), nb = nodeEls.get(l.b);
          if (na) na.classList.add('hi');
          if (nb) nb.classList.add('hi');
        }
      }
    });
    canvas.addEventListener('mouseleave', () => { if (!activeKind) clearTrace(); });
    box.addEventListener('dblclick', e => {
      if (e.target.closest('.port')) return;
      const node = e.target.closest('.node[data-dev]');
      if (node) { const d = BY_ID.get(node.dataset.dev); if (d) go(d.tab, d.id); }
    });
    svg.addEventListener('click', e => { const p = e.target.closest('.wire[data-i]'); if (p) cut(+p.dataset.i); });
    list.addEventListener('click', e => { const b = e.target.closest('[data-cut]'); if (b) cut(+b.dataset.cut); });
    pane.addEventListener('click', e => {
      const lg = e.target.closest('[data-lg-kind]');
      if (lg) {
        const k = lg.dataset.lgKind;
        activeKind = activeKind === k ? null : k;
        applyKindFilter();
        return;
      }
      const zb = e.target.closest('[data-zoom]');
      if (zb) {
        const act = zb.dataset.zoom;
        if (act === 'in') applyZoom(zoom + 0.1);
        else if (act === 'out') applyZoom(zoom - 0.1);
        else if (act === 'reset') applyZoom(1);
        else if (act === 'fit') fitZoom();
        return;
      }
      const vb = e.target.closest('[data-topo-v]');
      if (!vb) return;
      const v = vb.dataset.topoV;
      pane.dataset.topoView = v;
      pane.querySelectorAll('[data-topo-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.topoV === v)));
      if (v === 'canvas') requestAnimationFrame(() => applyZoom(zoom));
    });
    let drag = null, keyFrom = null;
    const point = e => (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
    const onDown = e => {
      if (e.target.closest('.node__go')) return;
      const port = e.target.closest('.port');
      const node = e.target.closest('.node');
      if (!node) return;
      if (port) {
        if (port.dataset.side !== 'out') return;
        e.preventDefault();
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        el.setAttribute('class', 'draft');
        svg.appendChild(el);
        draft = { from: node.dataset.id, start: center(port, canvas.getBoundingClientRect()), el };
        port.classList.add('src');
        return;
      }
      if (!e.target.closest('.node__hd')) return;
      e.preventDefault();
      const n = model.nodes.find(x => x.id === node.dataset.id), p = point(e);
      drag = { n, el: node, sx: p.clientX, sy: p.clientY, ox: n.x, oy: n.y };
      node.classList.add('drag');
    };
    const onMove = e => {
      if (!drag && !draft) return;
      const p = point(e);
      if (e.cancelable) e.preventDefault();
      if (drag) {
        const cw = Math.max(1, canvas.offsetWidth), ch = Math.max(1, canvas.offsetHeight);
        const mx = Math.max(0, 1 - (drag.el.offsetWidth + 18) / cw), my = Math.max(0, 1 - (drag.el.offsetHeight + 14) / ch);
        drag.n.x = Math.min(mx, Math.max(0, drag.ox + (p.clientX - drag.sx) / (cw * zoom)));
        drag.n.y = Math.min(my, Math.max(0, drag.oy + (p.clientY - drag.sy) / (ch * zoom)));
        drag.el.style.left = (drag.n.x * 100).toFixed(2) + '%';
        drag.el.style.top = (drag.n.y * 100).toFixed(2) + '%';
        drawSoon();
      }
      if (draft) {
        const b = canvas.getBoundingClientRect();
        draft.el.setAttribute('d', curve(draft.start, { x: (p.clientX - b.left) / zoom, y: (p.clientY - b.top) / zoom }, canvas.offsetWidth));
      }
    };
    const onCancel = () => {
      if (drag) { drag.el.classList.remove('drag'); drag = null; }
      if (draft) { draft.el.remove(); draft = null; clearSrc(); drawWires(); }
    };
    const onUp = e => {
      if (drag) { drag.el.classList.remove('drag'); drag = null; save(); }
      if (draft) {
        const p = point(e);
        const hitEl = document.elementFromPoint(p.clientX, p.clientY);
        const pin = hitEl && hitEl.closest && hitEl.closest('.port.in');
        const to = pin && pin.closest('.node').dataset.id;
        const from = draft.from;
        draft.el.remove(); draft = null; clearSrc();
        if (!addLink(from, to)) drawWires();
      }
    };
    const onTopoKey = e => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && undoStack.length && !palOpen()) {
        e.preventDefault();
        undoCut();
      }
    };
    box.addEventListener('mousedown', onDown);
    box.addEventListener('touchstart', onDown, { passive: false });
    box.addEventListener('keydown', e => {
      const port = e.target.closest('.port');
      if (!port || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      const id = port.closest('.node').dataset.id;
      if (port.dataset.side === 'out') { keyFrom = id; clearSrc(); port.classList.add('src'); toast('已选择连线起点，请选择输入端口'); }
      else if (keyFrom) { addLink(keyFrom, id); keyFrom = null; clearSrc(); }
    });
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onCancel);
    window.addEventListener('resize', drawSoon);
    window.addEventListener('keydown', onTopoKey);
    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(() => drawSoon());
      ro.observe(stageEl);
    }
    topoOff = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchcancel', onCancel);
      window.removeEventListener('resize', drawSoon);
      window.removeEventListener('keydown', onTopoKey);
      if (ro) ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      topoOff = null;
    };
    resetBtn.addEventListener('click', () => resetTopology(false));
    // 若画布略宽于当前桌面视口，自动轻度适配以减少横向滚动条
    if (!FLOW.matches && stageEl.clientWidth > 0 && stageEl.clientWidth < BASE_W) fitZoom();
    else applyZoom(1);
    draw();
    if (pendingPing) {
      const nid = pendingPing;
      pendingPing = null;
      pane.dataset.topoView = 'canvas';
      pane.querySelectorAll('[data-topo-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.topoV === 'canvas')));
      requestAnimationFrame(() => {
        applyZoom(zoom);
        drawWires();
        const target = nodeEls.get(nid);
        if (target) {
          target.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center', inline: 'center' });
          target.classList.add('ping');
          setTimeout(() => target.classList.remove('ping'), 3200);
        }
      });
    }
  }

  // ---------- Toast / 复制 ----------
  let toastT = 0, toastActFn = null;
  function toast(msg, opts = {}) {
    const el = $('#toast'), msgEl = $('#toastMsg'), actEl = $('#toastAct');
    msgEl.textContent = msg;
    if (opts.action && opts.action.run) {
      toastActFn = opts.action.run;
      actEl.textContent = opts.action.label || '撤销';
      actEl.hidden = false;
      el.classList.add('has-act');
    } else {
      toastActFn = null;
      actEl.hidden = true;
      el.classList.remove('has-act');
    }
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => { el.classList.remove('show'); toastActFn = null; }, opts.duration || 1800);
  }
  async function copy(text, okMsg) {
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      toast(okMsg);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      toast(ok ? okMsg : '复制失败，请手动复制');
    }
  }

  // ---------- 命令面板（Ctrl/⌘ K 或 /）：跨分区搜设备、时期、分区与操作 ----------
  const pal = $('#palette'), input = $('#q'), palList = $('#paletteList'), palCount = $('#paletteCount'), qClear = $('#qClear');
  let results = [], cursor = 0, palFrom = null;
  const tokens = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);
  // 命中片段：优先展示命中的那一行规格
  function snippetOf(d, toks) {
    if (!toks.length) return d.kind === 'era' ? `${d.from} – ${d.to} · ${d.h.tag}` : (d.badge || d.sub || '');
    const lines = d.kind === 'era' ? d.h.body : (d.specs || []).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map(x => `${k} · ${x}`));
    const line = [d.sub, ...lines].find(l => l && toks.some(t => l.toLowerCase().includes(t)));
    if (!line) return d.kind === 'era' ? d.h.tag : (d.badge || '');
    const at = line.toLowerCase().indexOf(toks.find(t => line.toLowerCase().includes(t)));
    return (at > 28 ? '…' + line.slice(at - 20) : line).slice(0, 120);
  }
  const ACTIONS = [
    { label: '一键展开 / 收起全部规格', sub: '清单 ↔ 全规格（E）', icon: 'doc', run: () => setMode() },
    { label: '切换配色', sub: THEMES.map(t => t.name).join(' / ') + '（T）', icon: 'bolt', run: cycleTheme },
    { label: '复制当前条目链接', sub: '深链直达检视器', icon: 'link', run: () => act('link') },
    { label: '重置拓扑布局', sub: '恢复默认节点位置与连线', icon: 'reset', run: () => resetTopology(true) }
  ];
  function setQuery(q) {
    input.value = q;
    state.q = q.trim();
    cursor = 0;
    renderPalette();
    palList.scrollTop = 0;
    input.focus();
  }
  function buildResults() {
    const toks = tokens();
    const out = [];
    const tm = topoMeta();
    const tabsHit = TABS.filter(t => !toks.length || hit(`${t.name} ${t.label} ${t.short} ${t.id}`.toLowerCase(), toks));
    tabsHit.forEach(t => out.push({ group: '分区', icon: TAB_ICON[t.id], title: `${t.idx} · ${t.label}`, sub: t.id === 'topology' ? `${TOPO_SEED.nodes.length} 节点 · ${tm.linkCount} 链路` : `${BY_TAB[t.id].length} 条`, run: () => go(t.id) }));
    if (!toks.length) {
      distOf(DEVICES).forEach(([s, n]) => {
        out.push({
          group: '按状态检索',
          icon: 'search',
          title: `筛选「${stLabel(s)}」设备`,
          sub: `全库共 ${n} 台处于${stLabel(s)}状态`,
          st: s,
          right: `${n} 台`,
          keepOpen: true,
          run: () => setQuery(stLabel(s))
        });
      });
    }
    if (toks.length) {
      const fullQ = toks.join(' ');
      const wordRes = toks.map(k => new RegExp('(?:^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z0-9])', 'i'));
      const score = d => {
        const t = titleOf(d).toLowerCase();
        const tags = (d.tags || '').toLowerCase();
        const meta = ((d.badge || '') + ' ' + (d.flag || '')).toLowerCase();
        if (t === fullQ) return 0;
        if (t.includes(fullQ)) return 1;
        if (wordRes.every(re => re.test(t))) return 2;
        if (tags.includes(fullQ) || wordRes.every(re => re.test(t + ' ' + tags))) return 3;
        if (toks.every(k => t.includes(k))) return 4;
        if (toks.every(k => (t + ' ' + meta).includes(k))) return 5;
        if (toks.every(k => (t + ' ' + tags).includes(k))) return 6;
        return 7;
      };
      const devs = DEVICES.filter(d => hit(hay(d), toks)).sort((a, b) => score(a) - score(b)).slice(0, 50);
      devs.forEach(d => out.push({ group: '设备', icon: TAB_ICON[d.tab], title: d.title, sub: snippetOf(d, toks), st: d.status, right: `${tabOf(d.tab).name} · ${stLabel(d.status)}`, run: () => go(d.tab, d.id) }));
      ERAS.filter(e => hit(hay(e), toks)).forEach(e => out.push({ group: '编年史', icon: 'timeline', title: `P${e.p} · ${e.h.title}`, sub: snippetOf(e, toks), right: `${e.from} – ${e.to}`, run: () => go('history', e.id) }));
    }
    ACTIONS.filter(a => !toks.length || hit((a.label + ' ' + a.sub).toLowerCase(), toks)).forEach(a => out.push({ group: '操作', icon: a.icon, title: a.label, sub: a.sub, run: a.run }));
    return out;
  }
  function renderPalette() {
    results = buildResults();
    cursor = Math.min(cursor, Math.max(0, results.length - 1));
    if (qClear) qClear.hidden = !input.value;
    if (palCount) palCount.textContent = state.q ? `${results.length} 项命中` : `${DEVICES.length} 台设备`;
    if (!results.length) { palList.innerHTML = `<div class="pal-empty">没有匹配 “${esc(state.q)}” 的设备或时期</div>`; input.removeAttribute('aria-activedescendant'); return; }
    const gCounts = {};
    results.forEach(r => { gCounts[r.group] = (gCounts[r.group] || 0) + 1; });
    let g = '';
    palList.innerHTML = results.map((r, i) => {
      const hd = r.group !== g ? `<div class="pal-hd" role="presentation">${esc((g = r.group))} · ${gCounts[r.group]}</div>` : '';
      return `${hd}<div class="pal-item" role="option" id="pal-${i}" data-run="${i}" aria-selected="${i === cursor}"${r.st ? ` data-st="${r.st}"` : ''}>
        ${icon(r.icon || 'arrow')}<div style="min-width:0"><div class="pal-item__t">${hl(r.title)}</div>${r.sub ? `<div class="pal-item__s">${hl(r.sub)}</div>` : ''}</div>
        ${r.right ? `<span class="pal-item__r">${r.st ? '<i class="led"></i>' : ''}${esc(r.right)}</span>` : ''}</div>`;
    }).join('');
    input.setAttribute('aria-activedescendant', 'pal-' + cursor);
  }
  function setCursor(i) {
    if (!results.length) return;
    cursor = (i + results.length) % results.length;
    palList.querySelectorAll('.pal-item').forEach(el => el.setAttribute('aria-selected', String(+el.dataset.run === cursor)));
    input.setAttribute('aria-activedescendant', 'pal-' + cursor);
    const el = $('#pal-' + cursor);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
  const palOpen = () => !pal.hidden;
  function openPalette(q) {
    if (palOpen()) {
      if (typeof q === 'string') setQuery(q);
      else input.select();
      return;
    }
    palFrom = document.activeElement;
    pal.hidden = false;
    document.body.classList.add('lock');
    input.value = q || '';
    state.q = input.value.trim();
    cursor = 0;
    renderPalette();
    input.focus();
    input.select();
  }
  function closePalette(restore = true) {
    if (!palOpen()) return;
    pal.hidden = true;
    if (!isOpen()) document.body.classList.remove('lock');
    state.q = '';
    if (restore) (palFrom && document.contains(palFrom) ? palFrom : stage).focus({ preventScroll: true });
  }
  function runResult(i) {
    const r = results[i];
    if (!r) return;
    if (!r.keepOpen) closePalette(false);
    r.run();
  }
  let palT = 0;
  input.addEventListener('input', () => {
    clearTimeout(palT);
    palT = setTimeout(() => { state.q = input.value.trim(); cursor = 0; renderPalette(); palList.scrollTop = 0; }, 50);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(cursor + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(cursor - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(palT); state.q = input.value.trim(); results = buildResults(); runResult(Math.min(cursor, results.length - 1)); }
  });
  pal.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...pal.querySelectorAll('input, button:not([hidden]):not([disabled])')];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  palList.addEventListener('mousemove', e => { const it = e.target.closest('[data-run]'); if (it && +it.dataset.run !== cursor) setCursor(+it.dataset.run); });

  // ---------- 全局事件 ----------
  let listT = 0;
  stage.addEventListener('input', e => {
    if (e.target.id !== 'listFilter') return;
    clearTimeout(listT);
    const val = e.target.value;
    listT = setTimeout(() => { state.listQ = val.trim(); renderListBody(); }, 50);
  });
  stage.addEventListener('keydown', e => {
    if (e.target.id === 'listFilter' && e.key === 'Escape') {
      e.preventDefault();
      if (state.listQ) { e.target.value = ''; state.listQ = ''; renderListBody(); }
      else e.target.blur();
    }
  });

  document.addEventListener('click', e => {
    if (e.target.closest('#toastAct')) {
      if (toastActFn) { const fn = toastActFn; toastActFn = null; clearTimeout(toastT); $('#toast').classList.remove('show', 'has-act'); fn(); }
      return;
    }
    if (e.target.closest('#listFilterClr')) {
      const f = $('#listFilter');
      if (f) { f.value = ''; f.focus(); }
      state.listQ = '';
      renderListBody();
      return;
    }
    if (e.target.closest('#qClear')) { setQuery(''); return; }
    const run = e.target.closest('.palette [data-run]');
    if (run) { runResult(+run.dataset.run); return; }
    if (e.target.closest('.palette [data-close]')) { closePalette(); return; }
    if (e.target.closest('#cmdOpen, #statusSearch')) { openPalette(); return; }
    if (e.target.closest('#statusMode')) { setMode(); return; }
    if (e.target.closest('#statusTheme, #themeCycle')) { cycleTheme(); return; }
    const kpiBtn = e.target.closest('[data-kpi-tab]');
    if (kpiBtn) { setTab(kpiBtn.dataset.kpiTab); return; }
    const cpSpec = e.target.closest('[data-cp-spec]');
    if (cpSpec) {
      const host = cpSpec.closest('.dossier[data-id]');
      const d = host && BY_ID.get(host.dataset.id);
      const spec = d && specsOf(d)[+cpSpec.dataset.cpSpec];
      if (spec) copy(`${spec[0]}: ${specText(spec[1])}`, `已复制：${spec[0]}`);
      return;
    }
    const xref = e.target.closest('[data-xref], [data-go-dev]');
    if (xref) {
      const id = xref.dataset.xref || xref.dataset.goDev;
      const d = BY_ID.get(id);
      if (d) {
        go(d.tab, d.id);
        toast(`已定位：${titleOf(d)}`);
      }
      return;
    }
    const stJump = e.target.closest('[data-st-jump]');
    if (stJump) {
      const st = stJump.dataset.stJump;
      const inTabHas = isListTab(state.tab) && BY_TAB[state.tab].some(d => d.status === st);
      if (inTabHas) {
        state.status = state.status === st ? 'all' : st;
        renderStage();
        renderStatus();
        persist(false);
        toast(state.status === 'all' ? '已恢复全部状态' : `当前分区筛选：${stLabel(st)}`);
      } else {
        openPalette(stLabel(st));
      }
      return;
    }
    const th = e.target.closest('[data-theme-id]');
    if (th) { applyTheme(th.dataset.themeId, true); return; }
    const tab = e.target.closest('[data-tab]');
    if (tab) { if (tab.dataset.tab === state.tab && FLOW.matches) window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); else setTab(tab.dataset.tab); return; }
    const chip = e.target.closest('[data-filter]');
    if (chip) {
      state.status = chip.dataset.filter;
      renderStage();
      renderStatus();
      const c = $(`[data-filter="${CSS.escape(chip.dataset.filter)}"]`, stage);
      if (c) c.focus();
      persist(false);
      return;
    }
    const mode = e.target.closest('[data-mode]');
    if (mode) { setMode(mode.dataset.mode); return; }
    const pick = e.target.closest('[data-pick]');
    if (pick) { select(pick.dataset.pick, { open: true, scroll: !pick.classList.contains('row') }); return; }
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled) act(a.dataset.act, a);
  });

  document.addEventListener('keydown', e => {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'k' || k === 'K')) { e.preventDefault(); palOpen() ? closePalette() : openPalette(); return; }
    if (k === 'Escape') {
      if (palOpen()) { e.preventDefault(); closePalette(); return; }
      if (isOpen()) { e.preventDefault(); closeOverlay(); }
      return;
    }
    if (palOpen()) return;
    // 窄屏检视层：焦点陷阱与左右翻页
    if (k === 'Tab' && isOpen()) {
      const f = [...$('#insp').querySelectorAll('button:not([disabled]), a[href], input, [tabindex]:not([tabindex="-1"])')];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (isOpen() && (k === 'ArrowLeft' || k === 'ArrowRight')) {
      e.preventDefault();
      move(k === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (k === '/') { e.preventDefault(); openPalette(); return; }
    if (k === 'e' || k === 'E') { setMode(); return; }
    if (k === 't' || k === 'T') { cycleTheme(); return; }
    const listy = hasItems(state.tab) && state.mode !== 'full';
    if (listy && (k === 'j' || k === 'J' || (k === 'ArrowDown' && !isOpen()))) { e.preventDefault(); move(1); return; }
    if (listy && (k === 'k' || k === 'K' || (k === 'ArrowUp' && !isOpen()))) { e.preventDefault(); move(-1); return; }
    const n = parseInt(k, 10);
    if (n >= 1 && n <= TABS.length && !isOpen()) setTab(TABS[n - 1].id);
  });

  // 窄屏检视抽屉：支持左右轻扫切换上一条 / 下一条档案
  let touchActive = false, touchX = 0, touchY = 0;
  stage.addEventListener('touchstart', e => {
    if (!isOpen() || e.touches.length !== 1 || !e.target.closest('#insp')) { touchActive = false; return; }
    touchActive = true;
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
  }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!touchActive || !isOpen() || e.changedTouches.length !== 1) { touchActive = false; return; }
    const dx = e.changedTouches[0].clientX - touchX;
    const dy = e.changedTouches[0].clientY - touchY;
    touchActive = false;
    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      move(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  // 宽屏 ⇄ 窄屏切换：关闭覆盖层；进入宽屏时补上默认选中
  const onFlow = () => {
    if (!FLOW.matches) {
      closeOverlay(false);
      document.body.classList.remove('lock');
      if (hasItems(state.tab) && state.mode !== 'full' && !state.sel[state.tab]) renderStage();
    }
  };
  if (FLOW.addEventListener) FLOW.addEventListener('change', onFlow); else FLOW.addListener(onFlow);

  // 浏览器前进 / 后退：URL 为唯一来源
  window.addEventListener('hashchange', () => {
    const h = parseHash();
    if (palOpen()) closePalette(false);
    const tab = h.tab || (h.d && BY_ID.get(h.d).tab) || state.tab;
    if (tab !== state.tab) setTab(tab, { push: false, animate: false });
    if (h.d && BY_ID.get(h.d).tab === state.tab) {
      const target = BY_ID.get(h.d);
      if (state.mode === 'full' || state.listQ || (target.kind !== 'era' && state.status !== 'all' && target.status !== state.status)) {
        state.mode = 'list'; state.status = 'all'; state.listQ = ''; state.sel[state.tab] = h.d;
        renderStage(); renderStatus();
      }
      if (state.sel[state.tab] !== h.d || (FLOW.matches && !isOpen())) select(h.d, { open: true });
    } else if (!h.d && isOpen()) closeOverlay();
    if (h.q) openPalette(h.q);
  });

  // ---------- 启动 ----------
  (function boot() {
    const v = $('#siteVersion');
    if (v && SITE.version) v.textContent = 'v' + SITE.version;
    const h = parseHash();
    const saved = store.get('ga.tab');
    state.tab = h.tab || (h.d && BY_ID.get(h.d).tab) || (tabOf(saved) ? saved : 'rigs');
    if (h.d && BY_ID.get(h.d).tab !== state.tab) state.tab = BY_ID.get(h.d).tab;
    if (h.d) state.sel[state.tab] = h.d;
    const m = store.get('ga.mode');
    state.mode = m === 'full' || (!m && store.get('ga.expand') === '1') ? 'full' : 'list';
    if (h.d) state.mode = 'list';
    renderThemes();
    applyTheme(document.documentElement.dataset.theme || store.get('ga.theme') || THEMES[0].id, false);
    renderSectors();
    renderSys();
    renderStatus();
    renderStage();
    tickClock();
    setInterval(tickClock, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tickClock(); });
    if (h.d && FLOW.matches) openOverlay();
    persist(false);
    if (h.q) openPalette(h.q);
  })();
})();
