// === App registry ===
const APPS = {
  explorer: { name: 'File Explorer', icon: '📁', render: renderExplorer, w: 720, h: 460 },
  browser: { name: 'Edge', icon: '🌐', render: renderBrowser, w: 800, h: 540 },
  notepad: { name: 'Notepad', icon: '📝', render: renderNotepad, w: 560, h: 400 },
  calculator: { name: 'Calculator', icon: '🧮', render: renderCalculator, w: 320, h: 440 },
  settings: { name: 'Settings', icon: '⚙', render: renderSettings, w: 720, h: 480 },
  about: { name: 'About Windows 12', icon: 'ℹ', render: renderAbout, w: 460, h: 360 },
  store: { name: 'Microsoft Store', icon: '🛍️', render: renderStore, w: 600, h: 420 },
  photos: { name: 'Photos', icon: '🖼️', render: renderPhotos, w: 640, h: 460 },
  music: { name: 'Music', icon: '🎵', render: renderMusic, w: 540, h: 400 },
  terminal: { name: 'Terminal', icon: '⌨️', render: renderTerminal, w: 640, h: 420 },
};

const DESKTOP_ICONS = ['explorer', 'browser', 'notepad', 'calculator', 'settings', 'about'];
const PINNED = ['explorer', 'browser', 'notepad', 'calculator', 'settings', 'store', 'photos', 'music', 'terminal', 'about'];
const RECOMMENDED = ['notepad', 'calculator', 'about', 'browser', 'settings', 'photos'];

// === State ===
const windows = new Map();
const TASKBAR_HEIGHT = 56;
const Z_WINDOW_BASE = 200;
const Z_WINDOW_MAX = 8000;
let zCounter = Z_WINDOW_BASE;
let activeWin = null;
const lastActiveByApp = new Map();

function getDesktopBounds() {
  return {
    w: window.innerWidth,
    h: Math.max(0, window.innerHeight - TASKBAR_HEIGHT),
  };
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function clampWindowToDesktop(winEl) {
  const { w: dw, h: dh } = getDesktopBounds();
  const rect = winEl.getBoundingClientRect();
  const minVisible = 40;
  const left = clamp(rect.left, -rect.width + minVisible, dw - minVisible);
  const top = clamp(rect.top, 0, dh - minVisible);
  winEl.style.left = left + 'px';
  winEl.style.top = top + 'px';
}

function ensureZCounterRoom() {
  if (zCounter <= Z_WINDOW_MAX) return;
  const ordered = [...windows.values()].sort((a, b) => (parseInt(a.el.style.zIndex) || 0) - (parseInt(b.el.style.zIndex) || 0));
  zCounter = Z_WINDOW_BASE;
  for (const w of ordered) w.el.style.zIndex = ++zCounter;
}

// === Boot ===
setTimeout(() => {
  document.getElementById('bootScreen').classList.add('fade');
  setTimeout(() => document.getElementById('bootScreen').remove(), 700);
}, 1800);

// === Desktop icons ===
const desktopIconsEl = document.getElementById('desktopIcons');
DESKTOP_ICONS.forEach(id => {
  const a = APPS[id];
  const el = document.createElement('div');
  el.className = 'desktop-icon';
  el.innerHTML = `<div class="icon-glyph">${a.icon}</div><div class="icon-label">${a.name}</div>`;
  el.ondblclick = () => openApp(id);
  el.onclick = (e) => {
    e.stopPropagation();
    document.querySelectorAll('.desktop-icon').forEach(i => i.classList.remove('selected'));
    el.classList.add('selected');
  };
  desktopIconsEl.appendChild(el);
});
document.getElementById('desktop').onclick = () => {
  document.querySelectorAll('.desktop-icon').forEach(i => i.classList.remove('selected'));
};

// === Start menu ===
const startMenuEl = document.getElementById('startMenu');
const startBtn = document.getElementById('startBtn');
function buildStartGrid(containerId, ids) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  ids.forEach(id => {
    const a = APPS[id];
    const item = document.createElement('div');
    item.className = 'start-app';
    item.innerHTML = `<div class="app-glyph">${a.icon}</div><div class="app-name">${a.name}</div>`;
    item.onclick = () => { openApp(id); toggleStart(false); };
    el.appendChild(item);
  });
}
buildStartGrid('startApps', PINNED);
buildStartGrid('recommendedApps', RECOMMENDED);

function toggleStart(force) {
  const open = force !== undefined ? force : !startMenuEl.classList.contains('open');
  startMenuEl.classList.toggle('open', open);
  startBtn.classList.toggle('active', open);
}
startBtn.onclick = (e) => { e.stopPropagation(); toggleStart(); };
document.addEventListener('click', (e) => {
  if (!startMenuEl.contains(e.target) && e.target !== startBtn) toggleStart(false);
});

// Power button
document.querySelector('.power-btn').onclick = () => {
  if (confirm('Shut down Windows 12?')) {
    document.body.innerHTML = '<div style="position:fixed;inset:0;background:#000;display:flex;align-items:center;justify-content:center;color:#666;font-family:Outfit,sans-serif;font-size:18px;">Goodbye.</div>';
  }
};

// Taskbar app buttons
document.querySelectorAll('.taskbar-btn[data-app]').forEach(btn => {
  btn.onclick = () => {
    const app = btn.dataset.app;
    const lastId = lastActiveByApp.get(app);
    const candidate = (lastId && windows.get(lastId)) || [...windows.values()].reverse().find(w => w.appId === app);
    if (!candidate) return openApp(app);

    if (activeWin === candidate.id && !candidate.el.classList.contains('minimized')) {
      minimizeWindow(candidate.id);
      return;
    }

    restoreWindow(candidate.id);
    focusWindow(candidate.id);
  };
});

// === Window manager ===
function openApp(appId) {
  const app = APPS[appId];
  if (!app) return;
  const id = 'win-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  const win = document.createElement('div');
  win.className = 'window';
  win.id = id;
  const { w: dw, h: dh } = getDesktopBounds();
  const w = Math.min(app.w || 500, Math.max(280, dw - 40));
  const h = Math.min(app.h || 360, Math.max(220, dh - 40));
  const offset = windows.size * 28;
  const left = clamp((dw - w) / 2 + offset, 12, Math.max(12, dw - 12));
  const top = clamp((dh - h) / 2 + offset, 12, Math.max(12, dh - 12));
  win.style.width = w + 'px';
  win.style.height = h + 'px';
  win.style.left = left + 'px';
  win.style.top = top + 'px';
  win.style.zIndex = ++zCounter;
  ensureZCounterRoom();

  win.innerHTML = `
    <div class="titlebar">
      <span style="margin-right:8px;">${app.icon}</span>
      <span class="title">${app.name}</span>
      <div class="controls">
        <button class="ctl-min" title="Minimize">─</button>
        <button class="ctl-max" title="Maximize">▢</button>
        <button class="ctl-close" title="Close">✕</button>
      </div>
    </div>
    <div class="window-body"></div>
  `;
  document.body.appendChild(win);

  // Render content
  const body = win.querySelector('.window-body');
  app.render(body, id);

  // Controls
  win.querySelector('.ctl-close').onclick = () => closeWindow(id);
  win.querySelector('.ctl-min').onclick = () => minimizeWindow(id);
  let maximized = false;
  let prevRect = null;
  win.querySelector('.ctl-max').onclick = () => {
    if (!maximized) {
      prevRect = { left: win.style.left, top: win.style.top, width: win.style.width, height: win.style.height };
      win.style.left = '0'; win.style.top = '0';
      win.style.width = '100vw'; win.style.height = 'calc(100vh - 56px)';
      win.style.borderRadius = '0';
      maximized = true;
    } else {
      Object.assign(win.style, prevRect);
      win.style.borderRadius = '12px';
      maximized = false;
      clampWindowToDesktop(win);
    }
  };

  // Drag (pointer events: mouse + touch)
  const titlebar = win.querySelector('.titlebar');
  titlebar.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.tagName === 'BUTTON' || maximized) return;
    restoreWindow(id);
    focusWindow(id);
    titlebar.setPointerCapture(e.pointerId);
    const startX = e.clientX, startY = e.clientY;
    const sl = parseFloat(win.style.left) || 0;
    const st = parseFloat(win.style.top) || 0;
    const onMove = (ev) => {
      win.style.left = (sl + ev.clientX - startX) + 'px';
      win.style.top = (st + ev.clientY - startY) + 'px';
      clampWindowToDesktop(win);
    };
    const onUp = () => {
      titlebar.removeEventListener('pointermove', onMove);
      titlebar.removeEventListener('pointerup', onUp);
      titlebar.removeEventListener('pointercancel', onUp);
    };
    titlebar.addEventListener('pointermove', onMove);
    titlebar.addEventListener('pointerup', onUp);
    titlebar.addEventListener('pointercancel', onUp);
  });

  win.addEventListener('mousedown', () => {
    restoreWindow(id);
    focusWindow(id);
  });

  windows.set(id, { id, el: win, appId });
  focusWindow(id);
  updateTaskbarIndicators();
}

function focusWindow(id) {
  const w = windows.get(id);
  if (!w) return;
  w.el.style.zIndex = ++zCounter;
  ensureZCounterRoom();
  activeWin = id;
  lastActiveByApp.set(w.appId, id);
  updateTaskbarIndicators();
}

function minimizeWindow(id) {
  const w = windows.get(id);
  if (!w) return;
  w.el.classList.add('minimized');
  if (activeWin === id) activeWin = null;
  updateTaskbarIndicators();
}

function restoreWindow(id) {
  const w = windows.get(id);
  if (!w) return;
  w.el.classList.remove('minimized');
  updateTaskbarIndicators();
}

function closeWindow(id) {
  const w = windows.get(id);
  if (!w) return;
  w.el.style.transition = 'opacity 0.15s, transform 0.15s';
  w.el.style.opacity = '0';
  w.el.style.transform = 'scale(0.95)';
  setTimeout(() => {
    w.el.remove();
    windows.delete(id);
    if (activeWin === id) activeWin = null;
    if (lastActiveByApp.get(w.appId) === id) lastActiveByApp.delete(w.appId);
    updateTaskbarIndicators();
  }, 150);
}

function updateTaskbarIndicators() {
  document.querySelectorAll('.taskbar-btn[data-app]').forEach(btn => {
    const open = [...windows.values()].some(w => w.appId === btn.dataset.app);
    btn.classList.toggle('has-window', open);
    const active = activeWin && windows.get(activeWin)?.appId === btn.dataset.app && !windows.get(activeWin)?.el.classList.contains('minimized');
    btn.classList.toggle('active', !!active);
  });
}

// === App renderers ===
function renderExplorer(body) {
  body.style.padding = '0';
  body.innerHTML = `
    <div class="file-explorer">
      <div class="fe-sidebar">
        <div class="fe-side-item active">⌂ Home</div>
        <div class="fe-side-item">📄 Documents</div>
        <div class="fe-side-item">🖼️ Pictures</div>
        <div class="fe-side-item">🎵 Music</div>
        <div class="fe-side-item">⬇ Downloads</div>
        <div class="fe-side-item">💻 This PC</div>
      </div>
      <div class="fe-main">
        <div style="font-size:18px; margin-bottom:14px; font-weight:500;">Home</div>
        <div class="fe-grid">
          <div class="fe-item"><span class="fe-icon">📁</span>Documents</div>
          <div class="fe-item"><span class="fe-icon">📁</span>Pictures</div>
          <div class="fe-item"><span class="fe-icon">📁</span>Music</div>
          <div class="fe-item"><span class="fe-icon">📁</span>Videos</div>
          <div class="fe-item"><span class="fe-icon">📁</span>Downloads</div>
          <div class="fe-item"><span class="fe-icon">📄</span>readme.txt</div>
          <div class="fe-item"><span class="fe-icon">🖼️</span>vacation.jpg</div>
          <div class="fe-item"><span class="fe-icon">📊</span>budget.xlsx</div>
        </div>
      </div>
    </div>
  `;
  body.querySelectorAll('.fe-side-item').forEach(it => {
    it.onclick = () => {
      body.querySelectorAll('.fe-side-item').forEach(x => x.classList.remove('active'));
      it.classList.add('active');
    };
  });
}

function renderBrowser(body) {
  body.style.padding = '0';
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  body.innerHTML = `
    <div class="browser-bar">
      <button>←</button><button>→</button><button>↻</button>
      <input value="https://windows12.local/welcome" />
    </div>
    <div class="browser-content">
      <h1>Welcome to Edge</h1>
      <p style="opacity:0.7; margin-bottom:24px;">Your browser, reimagined for Windows 12.</p>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:14px; max-width:520px; margin:0 auto;">
        <div style="background:rgba(255,255,255,0.06); padding:18px; border-radius:10px;">
          <div style="font-size:32px; margin-bottom:8px;">📰</div>
          <div style="font-size:13px;">News</div>
        </div>
        <div style="background:rgba(255,255,255,0.06); padding:18px; border-radius:10px;">
          <div style="font-size:32px; margin-bottom:8px;">🎮</div>
          <div style="font-size:13px;">Gaming</div>
        </div>
        <div style="background:rgba(255,255,255,0.06); padding:18px; border-radius:10px;">
          <div style="font-size:32px; margin-bottom:8px;">⚡</div>
          <div style="font-size:13px;">Tech</div>
        </div>
      </div>
    </div>
  `;
}

function renderNotepad(body) {
  body.style.padding = '0';
  body.innerHTML = `<div class="notepad" style="height:100%;"><textarea placeholder="Start typing…">Welcome to Notepad.

This is a fully functional text editor. Type anything you want here — it'll persist as long as the window is open.

Try opening multiple windows, dragging them around, or maximizing them.</textarea></div>`;
}

function renderCalculator(body) {
  body.style.padding = '0';
  body.innerHTML = `
    <div class="calculator">
      <div class="calc-display" id="calcDisp">0</div>
      <div class="calc-buttons">
        <button class="calc-btn" data-v="C">C</button>
        <button class="calc-btn" data-v="±">±</button>
        <button class="calc-btn" data-v="%">%</button>
        <button class="calc-btn op" data-v="/">÷</button>
        <button class="calc-btn" data-v="7">7</button>
        <button class="calc-btn" data-v="8">8</button>
        <button class="calc-btn" data-v="9">9</button>
        <button class="calc-btn op" data-v="*">×</button>
        <button class="calc-btn" data-v="4">4</button>
        <button class="calc-btn" data-v="5">5</button>
        <button class="calc-btn" data-v="6">6</button>
        <button class="calc-btn op" data-v="-">−</button>
        <button class="calc-btn" data-v="1">1</button>
        <button class="calc-btn" data-v="2">2</button>
        <button class="calc-btn" data-v="3">3</button>
        <button class="calc-btn op" data-v="+">+</button>
        <button class="calc-btn" style="grid-column:span 2;" data-v="0">0</button>
        <button class="calc-btn" data-v=".">.</button>
        <button class="calc-btn eq" data-v="=">=</button>
      </div>
    </div>
  `;
  const disp = body.querySelector('#calcDisp');
  let expr = '';
  body.querySelectorAll('.calc-btn').forEach(b => {
    b.onclick = () => {
      const v = b.dataset.v;
      if (v === 'C') { expr = ''; disp.textContent = '0'; return; }
      if (v === '=') {
        try {
          const r = Function('"use strict";return (' + (expr || '0') + ')')();
          expr = String(r);
          disp.textContent = expr;
        } catch { disp.textContent = 'Error'; expr = ''; }
        return;
      }
      if (v === '±') {
        if (expr && !isNaN(parseFloat(expr))) {
          expr = String(-parseFloat(expr));
          disp.textContent = expr;
        }
        return;
      }
      if (v === '%') {
        if (expr) { expr = String(parseFloat(expr) / 100); disp.textContent = expr; }
        return;
      }
      expr += v;
      disp.textContent = expr;
    };
  });
}

function renderSettings(body) {
  body.style.padding = '0';
  body.innerHTML = `
    <div class="settings-app">
      <div class="settings-nav">
        <div class="settings-nav-item active" data-pane="system">🖥️ System</div>
        <div class="settings-nav-item" data-pane="personal">🎨 Personalization</div>
        <div class="settings-nav-item" data-pane="apps">📦 Apps</div>
        <div class="settings-nav-item" data-pane="accounts">👤 Accounts</div>
        <div class="settings-nav-item" data-pane="privacy">🔒 Privacy</div>
        <div class="settings-nav-item" data-pane="update">↻ Windows Update</div>
      </div>
      <div class="settings-content" id="settingsContent"></div>
    </div>
  `;
  const panes = {
    system: `<h2>System</h2>
      <div class="setting-row"><div><div>Dark mode</div><small style="opacity:0.6;">Always on for that OS feel</small></div><div class="toggle on"></div></div>
      <div class="setting-row"><div><div>Transparency effects</div><small style="opacity:0.6;">Acrylic backgrounds</small></div><div class="toggle on"></div></div>
      <div class="setting-row"><div><div>Animations</div></div><div class="toggle on"></div></div>
      <div class="setting-row"><div><div>Notifications</div></div><div class="toggle"></div></div>`,
    personal: `<h2>Personalization</h2>
      <p style="opacity:0.7; margin-bottom:14px;">Background, colors, and themes.</p>
      <div class="setting-row"><div>Theme</div><div>Aurora (default)</div></div>
      <div class="setting-row"><div>Accent color</div><div style="display:flex; gap:6px;">
        <span style="width:22px;height:22px;border-radius:50%;background:#4a9eff;display:inline-block;border:2px solid #fff;"></span>
        <span style="width:22px;height:22px;border-radius:50%;background:#b14ae2;display:inline-block;"></span>
        <span style="width:22px;height:22px;border-radius:50%;background:#4ae2c5;display:inline-block;"></span>
        <span style="width:22px;height:22px;border-radius:50%;background:#e2b14a;display:inline-block;"></span>
      </div></div>`,
    apps: `<h2>Apps</h2>
      <p style="opacity:0.7;">Installed: ${Object.keys(APPS).length} apps</p>`,
    accounts: `<h2>Accounts</h2>
      <div style="display:flex; align-items:center; gap:14px; padding:18px; background:rgba(255,255,255,0.04); border-radius:10px;">
        <div class="user-avatar" style="width:56px; height:56px; font-size:24px;">U</div>
        <div><div style="font-weight:500;">User</div><small style="opacity:0.6;">Local account</small></div>
      </div>`,
    privacy: `<h2>Privacy</h2>
      <div class="setting-row"><div>Send diagnostic data</div><div class="toggle"></div></div>
      <div class="setting-row"><div>Personalized ads</div><div class="toggle"></div></div>`,
    update: `<h2>Windows Update</h2>
      <div style="padding:18px; background:rgba(74,158,255,0.15); border-radius:10px; border:1px solid rgba(74,158,255,0.3);">
        <div style="font-weight:500; margin-bottom:4px;">✓ You're up to date</div>
        <small style="opacity:0.7;">Last checked: just now</small>
      </div>`,
  };
  const cont = body.querySelector('#settingsContent');
  cont.innerHTML = panes.system;
  body.querySelectorAll('.settings-nav-item').forEach(n => {
    n.onclick = () => {
      body.querySelectorAll('.settings-nav-item').forEach(x => x.classList.remove('active'));
      n.classList.add('active');
      cont.innerHTML = panes[n.dataset.pane];
      cont.querySelectorAll('.toggle').forEach(t => t.onclick = () => t.classList.toggle('on'));
    };
  });
  cont.querySelectorAll('.toggle').forEach(t => t.onclick = () => t.classList.toggle('on'));
}

function renderAbout(body) {
  body.innerHTML = `
    <div style="text-align:center; padding:20px;">
      <div style="font-size:80px; margin-bottom:12px; background:linear-gradient(135deg,#4a9eff,#b14ae2); -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text;">⊞</div>
      <h2 style="font-weight:300; font-size:28px; margin-bottom:8px;">Windows 12</h2>
      <p style="opacity:0.7; margin-bottom:20px;">A web-based desktop simulation</p>
      <div style="background:rgba(255,255,255,0.04); border-radius:10px; padding:16px; text-align:left; font-size:13px; line-height:2;">
        <div><strong>Edition:</strong> Windows 12 Pro (Concept)</div>
        <div><strong>Version:</strong> 12.0.1</div>
        <div><strong>Build:</strong> 26100.web</div>
        <div><strong>Processor:</strong> Browser JS Engine</div>
        <div><strong>Memory:</strong> ${navigator.deviceMemory || '?'} GB</div>
      </div>
      <p style="margin-top:20px; font-size:11px; opacity:0.5;">Not affiliated with Microsoft. This is a fan-made concept.</p>
    </div>
  `;
}

function renderStore(body) {
  body.innerHTML = `
    <h2 style="margin-bottom:16px; font-weight:500;">Microsoft Store</h2>
    <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:12px;">
      ${['🎮 Game Hub','📺 Movies & TV','🎨 Paint+','📊 Office','🎧 Spotify','💬 Discord'].map(a => `
        <div style="background:rgba(255,255,255,0.05); padding:14px; border-radius:10px; display:flex; align-items:center; gap:12px;">
          <div style="font-size:32px;">${a.split(' ')[0]}</div>
          <div style="flex:1;">
            <div style="font-size:13px; font-weight:500;">${a.substring(2)}</div>
            <small style="opacity:0.6;">Free</small>
          </div>
          <button style="background:#4a9eff; color:#fff; border:none; padding:5px 12px; border-radius:14px; font-size:11px; cursor:pointer;">Get</button>
        </div>
      `).join('')}
    </div>
  `;
}

function renderPhotos(body) {
  const colors = ['#ff6b9d','#feca57','#48dbfb','#1dd1a1','#a29bfe','#fd79a8','#fdcb6e','#74b9ff','#55efc4','#fab1a0','#ffeaa7','#81ecec'];
  body.innerHTML = `
    <h2 style="margin-bottom:14px; font-weight:500;">Photos</h2>
    <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:8px;">
      ${colors.map(c => `<div style="aspect-ratio:1; background:linear-gradient(135deg, ${c}, ${c}88); border-radius:8px; cursor:pointer;"></div>`).join('')}
    </div>
  `;
}

function renderMusic(body) {
  body.innerHTML = `
    <div style="text-align:center; padding:20px;">
      <div style="width:200px; height:200px; margin:0 auto 20px; border-radius:14px; background:linear-gradient(135deg,#b14ae2,#4a9eff); display:flex; align-items:center; justify-content:center; font-size:80px; box-shadow:0 20px 50px rgba(74,158,255,0.4);">🎵</div>
      <div style="font-size:18px; font-weight:500;">Bohemian Rhapsody</div>
      <div style="opacity:0.6; margin-bottom:24px;">Queen — A Night at the Opera</div>
      <div style="height:4px; background:rgba(255,255,255,0.1); border-radius:2px; margin-bottom:8px;">
        <div style="width:35%; height:100%; background:#4a9eff; border-radius:2px;"></div>
      </div>
      <div style="display:flex; justify-content:space-between; font-size:11px; opacity:0.6; margin-bottom:18px;">
        <span>2:04</span><span>5:55</span>
      </div>
      <div style="display:flex; justify-content:center; gap:16px; font-size:24px;">
        <button style="background:transparent; border:none; color:#fff; cursor:pointer;">⏮</button>
        <button style="background:#4a9eff; border:none; color:#fff; width:50px; height:50px; border-radius:50%; cursor:pointer; font-size:18px;">⏸</button>
        <button style="background:transparent; border:none; color:#fff; cursor:pointer;">⏭</button>
      </div>
    </div>
  `;
}

function renderTerminal(body) {
  body.style.padding = '0';
  body.innerHTML = `
    <div style="background:#0d1117; height:100%; padding:14px; font-family:'JetBrains Mono',monospace; font-size:13px; overflow:auto;" id="termOut">
      <div style="color:#4a9eff;">Windows 12 Terminal [v12.0.1]</div>
      <div style="opacity:0.6; margin-bottom:10px;">Type 'help' for available commands.</div>
      <div id="termHistory"></div>
      <div style="display:flex; align-items:center;">
        <span style="color:#4a9eff;">user@win12</span><span style="opacity:0.5;">:~$&nbsp;</span>
        <input id="termInput" style="flex:1; background:transparent; border:none; color:#fff; font-family:inherit; font-size:inherit; outline:none;" autofocus />
      </div>
    </div>
  `;
  const out = body.querySelector('#termOut');
  const hist = body.querySelector('#termHistory');
  const input = body.querySelector('#termInput');
  input.focus();
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      const cmd = input.value.trim();
      const line = document.createElement('div');
      line.innerHTML = `<span style="color:#4a9eff;">user@win12</span><span style="opacity:0.5;">:~$ </span>${cmd}`;
      hist.appendChild(line);
      const res = document.createElement('div');
      res.style.marginBottom = '6px';
      if (cmd === 'help') res.textContent = 'Available: help, ls, whoami, date, echo <text>, clear, about';
      else if (cmd === 'ls') res.innerHTML = '<span style="color:#4a9eff;">Documents Pictures Music Downloads</span>';
      else if (cmd === 'whoami') res.textContent = 'user';
      else if (cmd === 'date') res.textContent = new Date().toString();
      else if (cmd === 'about') res.textContent = 'Windows 12 — a fan-made web concept.';
      else if (cmd.startsWith('echo ')) res.textContent = cmd.slice(5);
      else if (cmd === 'clear') { hist.innerHTML = ''; input.value = ''; return; }
      else if (cmd === '') {}
      else res.innerHTML = `<span style="color:#ff6b6b;">command not found: ${cmd}</span>`;
      hist.appendChild(res);
      input.value = '';
      out.scrollTop = out.scrollHeight;
    }
  };
  body.onclick = () => input.focus();
}

// === Clock ===
function updateClock() {
  const d = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const date = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  document.getElementById('clock').innerHTML = `${time}<br><span style="opacity:0.7;">${date}</span>`;
}
updateClock();
setInterval(updateClock, 1000 * 30);

// === Context menu ===
const ctxMenu = document.getElementById('contextMenu');
document.getElementById('desktop').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  ctxMenu.style.left = Math.min(e.clientX, window.innerWidth - 200) + 'px';
  ctxMenu.style.top = Math.min(e.clientY, window.innerHeight - 200) + 'px';
  ctxMenu.classList.add('open');
});
document.addEventListener('click', () => ctxMenu.classList.remove('open'));
ctxMenu.querySelectorAll('.ctx-item').forEach(it => {
  it.onclick = () => {
    const action = it.dataset.action;
    if (action === 'settings') openApp('settings');
    if (action === 'about') openApp('about');
    if (action === 'refresh') { document.body.style.opacity = '0.5'; setTimeout(() => document.body.style.opacity = '1', 150); }
    ctxMenu.classList.remove('open');
  };
});

// === Keyboard shortcuts ===
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    toggleStart(false);
    ctxMenu.classList.remove('open');
  }
  if (e.ctrlKey && e.key === 'Escape') {
    e.preventDefault();
    toggleStart();
  }
});

// Keep windows in-bounds on resize
window.addEventListener('resize', () => {
  for (const w of windows.values()) {
    if (!w.el.classList.contains('minimized')) clampWindowToDesktop(w.el);
  }
});
