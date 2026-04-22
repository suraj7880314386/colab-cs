/* ==============================================================
   CoLab.cs — Real-Time Collaborative CS Study Board
   --------------------------------------------------------------
   Architecture:
   - Firebase config is fetched from /api/config (Vercel serverless
     function reads env vars). This keeps secrets out of the bundle.
   - If config is missing/invalid, falls back to an in-memory mock
     DB so the page is still usable for screenshots / solo demo.
   ============================================================== */

(() => {
  'use strict';

  const state = {
    room: 'algo-101',
    lang: 'cpp',
    me:   { id: 'u_' + Math.random().toString(36).slice(2,8), name: '' },
    suppressNextEditorSync: false,
  };

  const STARTER_CODE = {
    cpp: `// K-th smallest element — Quickselect
#include <bits/stdc++.h>
using namespace std;

int partitionArr(vector<int>& a, int l, int r) {
    int pivot = a[r], i = l;
    for (int j = l; j < r; ++j)
        if (a[j] <= pivot) swap(a[i++], a[j]);
    swap(a[i], a[r]);
    return i;
}

int kthSmallest(vector<int>& a, int l, int r, int k) {
    if (l <= r) {
        int p = partitionArr(a, l, r);
        if (p - l == k - 1) return a[p];
        if (p - l > k - 1)  return kthSmallest(a, l, p - 1, k);
        return kthSmallest(a, p + 1, r, k - p + l - 1);
    }
    return INT_MAX;
}

int main() {
    vector<int> a = {7, 10, 4, 3, 20, 15};
    cout << kthSmallest(a, 0, a.size()-1, 3) << "\\n";
}`,
    python: `# K-th smallest element — Quickselect
def kth_smallest(a, k):
    if not a: return None
    pivot = a[len(a)//2]
    lo = [x for x in a if x < pivot]
    mid= [x for x in a if x == pivot]
    hi = [x for x in a if x > pivot]
    if k <= len(lo):            return kth_smallest(lo, k)
    if k <= len(lo) + len(mid): return pivot
    return kth_smallest(hi, k - len(lo) - len(mid))

print(kth_smallest([7, 10, 4, 3, 20, 15], 3))  # → 7
`,
    java: `// K-th smallest element — Quickselect
import java.util.*;

public class Main {
    static int partition(int[] a, int l, int r) {
        int pivot = a[r], i = l;
        for (int j = l; j < r; j++)
            if (a[j] <= pivot) { int t = a[i]; a[i++] = a[j]; a[j] = t; }
        int t = a[i]; a[i] = a[r]; a[r] = t;
        return i;
    }
    static int kth(int[] a, int l, int r, int k) {
        if (l > r) return Integer.MAX_VALUE;
        int p = partition(a, l, r);
        if (p - l == k - 1) return a[p];
        if (p - l >  k - 1) return kth(a, l, p - 1, k);
        return kth(a, p + 1, r, k - p + l - 1);
    }
    public static void main(String[] args) {
        int[] a = {7, 10, 4, 3, 20, 15};
        System.out.println(kth(a, 0, a.length - 1, 3));  // 7
    }
}`
  };

  /* =====================================================
     1. CONNECTION STATUS
     ===================================================== */
  function setConnStatus(label, good) {
    const el = document.getElementById('connStatus');
    const dot = document.getElementById('connDot');
    if (el)  el.textContent = label;
    if (dot) dot.style.background = good ? 'var(--green)' : 'var(--accent)';
  }

  /* =====================================================
     2. READ ROOM FROM URL
     ===================================================== */
  const urlParams = new URLSearchParams(window.location.search);
  const urlRoom = urlParams.get('room');
  if (urlRoom) {
    state.room = urlRoom.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
    const ri = document.getElementById('roomInput');
    if (ri) ri.value = state.room;
  }

  /* =====================================================
     3. MOCK DB (used if Firebase is unconfigured)
     ===================================================== */
  function buildMockDB() {
    const store = {};
    const listeners = {};
    const notify = (path) => {
      const segs = path.split('/');
      for (let i = segs.length; i >= 0; i--) {
        const p = segs.slice(0, i).join('/') || '/';
        (listeners[p] || []).forEach(fn => fn({ val: () => getAt(p) }));
      }
    };
    const getAt = (p) => {
      if (p === '/' || p === '') return store;
      return p.split('/').reduce((o, k) => (o || {})[k], store);
    };
    const setAt = (p, v) => {
      const keys = p.split('/');
      let o = store;
      for (let i = 0; i < keys.length - 1; i++) { o[keys[i]] = o[keys[i]] || {}; o = o[keys[i]]; }
      if (v === null) delete o[keys[keys.length-1]];
      else o[keys[keys.length-1]] = v;
    };
    const ref = (path) => ({
      set: (v) => { setAt(path, v); notify(path); return Promise.resolve(); },
      remove: () => { setAt(path, null); notify(path); return Promise.resolve(); },
      push: () => {
        const id = 'm_' + Math.random().toString(36).slice(2,10);
        return {
          key: id,
          set: (v) => { setAt(path + '/' + id, v); notify(path + '/' + id); return Promise.resolve(); }
        };
      },
      on: (evt, fn) => {
        listeners[path] = listeners[path] || [];
        listeners[path].push(fn);
        fn({ val: () => getAt(path) });
      },
      onDisconnect: () => ({ remove: () => Promise.resolve() }),
      child: (k) => ref(path + '/' + k),
    });
    return { ref };
  }

  /* =====================================================
     4. BOOT: fetch config, initialize DB
     ===================================================== */
  let db, usingMock = false;

  async function initDatabase() {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (!res.ok) throw new Error('config fetch failed');
      const cfg = await res.json();
      if (!cfg || !cfg.apiKey || !cfg.databaseURL || cfg.apiKey === 'YOUR_API_KEY') {
        throw new Error('config incomplete');
      }
      firebase.initializeApp(cfg);
      db = firebase.database();
      setConnStatus('live', true);

      // Track network connectivity
      firebase.database().ref('.info/connected').on('value', (s) => {
        setConnStatus(s.val() ? 'live' : 'reconnecting…', !!s.val());
      });

    } catch (e) {
      console.warn('[CoLab] Running in offline-mock mode:', e.message);
      usingMock = true;
      db = buildMockDB();
      setConnStatus('offline-mock', false);
      showToast('Firebase not configured — running in solo mode');
    }
  }

  /* =====================================================
     5. MONACO EDITOR
     ===================================================== */
  let editor;

  function initMonaco() {
    return new Promise((resolve) => {
      require.config({ paths: { 'vs': 'https://cdn.jsdelivr.net/npm/monaco-editor@0.44.0/min/vs' }});
      require(['vs/editor/editor.main'], function () {

        monaco.editor.defineTheme('colab-paper', {
          base: 'vs',
          inherit: true,
          rules: [
            { token: 'comment',  foreground: '7a6f63', fontStyle: 'italic' },
            { token: 'keyword',  foreground: 'd64933', fontStyle: 'bold' },
            { token: 'string',   foreground: '2d6a4f' },
            { token: 'number',   foreground: '1a1613' },
            { token: 'type',     foreground: '1a4d7a' },
          ],
          colors: {
            'editor.background': '#fbf7ef',
            'editor.foreground': '#1a1613',
            'editorLineNumber.foreground': '#b8aa98',
            'editor.lineHighlightBackground': '#efe7d7',
            'editorCursor.foreground': '#d64933',
            'editor.selectionBackground': '#f4c43055',
          }
        });

        editor = monaco.editor.create(document.getElementById('editor'), {
          value: STARTER_CODE[state.lang],
          language: 'cpp',
          theme: 'colab-paper',
          fontFamily: '"JetBrains Mono", monospace',
          fontSize: 14,
          lineHeight: 22,
          minimap: { enabled: false },
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          automaticLayout: true,
          padding: { top: 16, bottom: 16 },
        });

        let syncTimer = null;
        editor.onDidChangeModelContent(() => {
          updateStatusBar();
          if (state.suppressNextEditorSync) { state.suppressNextEditorSync = false; return; }
          markTyping();
          clearTimeout(syncTimer);
          syncTimer = setTimeout(() => {
            db.ref(dbPath('code/' + state.lang)).set({
              text: editor.getValue(),
              by: state.me.name || 'anon',
              at: Date.now()
            });
          }, 180);
        });

        editor.onDidChangeCursorPosition(updateStatusBar);
        resolve();
      });
    });
  }

  function updateStatusBar() {
    if (!editor) return;
    const pos = editor.getPosition();
    const cp = document.getElementById('cursorPos');
    const cc = document.getElementById('charCount');
    if (cp) cp.textContent = `Ln ${pos.lineNumber}, Col ${pos.column}`;
    if (cc) cc.textContent = `${editor.getValue().length} chars`;
  }

  /* =====================================================
     6. ROOM / REAL-TIME BINDINGS
     ===================================================== */
  function dbPath(sub) { return `rooms/${state.room}/${sub}`; }

  let presenceRef = null;

  function bindRoom() {
    if (!db || !editor) return;

    // Inbound code sync
    db.ref(dbPath('code/' + state.lang)).on('value', (snap) => {
      const v = snap.val();
      if (!v) {
        // Seed starter if missing
        db.ref(dbPath('code/' + state.lang)).set({
          text: STARTER_CODE[state.lang], by: 'system', at: Date.now()
        });
        return;
      }
      if (v.text === editor.getValue()) return;
      const pos = editor.getPosition();
      state.suppressNextEditorSync = true;
      editor.setValue(v.text);
      if (pos) editor.setPosition(pos);
      if (v.by && v.by !== (state.me.name || 'anon') && v.by !== 'system') {
        flashTyping(v.by);
      }
    });

    // Corrections
    db.ref(dbPath('corrections')).on('value', (snap) => {
      renderCorrections(snap.val() || {});
    });

    // Problem body
    const probRef = db.ref(dbPath('problem'));
    probRef.on('value', (s) => {
      const v = s.val();
      const el = document.getElementById('problemBody');
      if (v && v.html && v.html !== el.innerHTML && document.activeElement !== el) {
        el.innerHTML = v.html;
        renderMath();
      }
    });
    const probEl = document.getElementById('problemBody');
    probEl.addEventListener('input', debounce(() => {
      probRef.set({ html: probEl.innerHTML, at: Date.now() });
    }, 400));

    // Presence
    if (!usingMock) {
      presenceRef = db.ref(dbPath('presence/' + state.me.id));
      presenceRef.onDisconnect().remove();
      const writePresence = () => presenceRef.set({
        name: state.me.name || 'anon',
        lang: state.lang,
        at: Date.now(),
      });
      writePresence();
      db.ref(dbPath('presence')).on('value', (s) => renderPresence(s.val() || {}));
    } else {
      renderPresence({ [state.me.id]: { name: 'you (local)', lang: state.lang } });
    }
  }

  /* =====================================================
     7. CORRECTIONS
     ===================================================== */
  function renderCorrections(obj) {
    const list = document.getElementById('correctionList');
    const empty = document.getElementById('emptyState');
    const entries = Object.entries(obj).sort((a,b) => (b[1].at||0) - (a[1].at||0));

    document.getElementById('correctionCount').textContent = entries.length;

    if (entries.length === 0) {
      list.innerHTML = '';
      empty.style.display = '';
      return;
    }
    empty.style.display = 'none';

    list.innerHTML = entries.map(([id, c]) => {
      const mine = c.by === state.me.id;
      const when = c.at ? timeAgo(c.at) : '';
      return `
        <div class="correction ${mine ? 'own' : ''}">
          <div class="flex items-start justify-between gap-4 flex-wrap">
            <div class="flex items-center gap-3 flex-wrap">
              <span class="ticket">Line ${escapeHtml(String(c.line ?? '?'))}</span>
              <span class="display font-semibold text-lg">${escapeHtml(c.name || 'anon')}</span>
              <span class="kicker">· ${escapeHtml(c.lang || state.lang)} · ${when}</span>
            </div>
            ${mine ? `<button data-del="${id}" class="mono text-[11px] text-accent hover:underline">delete</button>` : ''}
          </div>
          ${c.wrong ? `<div class="mt-2 text-sm"><span class="kicker">was</span> <span class="mono text-[13px] line-through text-muted">${escapeHtml(c.wrong)}</span></div>` : ''}
          ${c.fix   ? `<div class="mt-1 text-sm"><span class="kicker">fix</span> <span class="mono text-[13px]">${escapeHtml(c.fix)}</span></div>` : ''}
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del');
        db.ref(dbPath('corrections/' + id)).remove();
      });
    });
  }

  function postCorrection() {
    const name  = document.getElementById('cName').value.trim()  || state.me.name || '';
    const line  = parseInt(document.getElementById('cLine').value, 10);
    const wrong = document.getElementById('cWrong').value.trim();
    const fix   = document.getElementById('cFix').value.trim();

    if (!name) return flashField('cName');
    if (!line) return flashField('cLine');
    if (!fix)  return flashField('cFix');

    const ref = db.ref(dbPath('corrections')).push();
    ref.set({
      name, line, wrong, fix,
      by:   state.me.id,
      lang: state.lang,
      at:   Date.now()
    });

    document.getElementById('cLine').value = '';
    document.getElementById('cWrong').value = '';
    document.getElementById('cFix').value = '';
  }

  function flashField(id) {
    const el = document.getElementById(id);
    el.style.boxShadow = '4px 4px 0 var(--accent)';
    setTimeout(() => el.style.boxShadow = '', 600);
    el.focus();
  }

  /* =====================================================
     8. PRESENCE
     ===================================================== */
  function renderPresence(obj) {
    const host = document.getElementById('presenceList');
    const arr = Object.values(obj);
    if (!arr.length) { host.innerHTML = '<span class="kicker">— none</span>'; return; }
    host.innerHTML = arr.slice(0, 6).map(u => {
      const initials = (u.name || 'anon').slice(0,2).toUpperCase();
      const color = colorFor(u.name || 'anon');
      return `<span title="${escapeHtml(u.name||'anon')}" class="w-6 h-6 rounded-full mono text-[10px] font-bold flex items-center justify-center text-paper" style="background:${color}">${initials}</span>`;
    }).join('') + (arr.length > 6 ? `<span class="kicker ml-1">+${arr.length-6}</span>` : '');
  }

  function colorFor(s) {
    let h = 0; for (const c of s) h = (h*31 + c.charCodeAt(0)) % 360;
    return `hsl(${h}, 55%, 32%)`;
  }

  let typingTimer;
  function markTyping() {
    const t = document.getElementById('typingIndicator');
    t.textContent = 'you typing';
    t.style.display = '';
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => t.style.display = 'none', 900);
  }
  function flashTyping(who) {
    const t = document.getElementById('typingIndicator');
    t.textContent = `${who} typing`;
    t.style.display = '';
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => t.style.display = 'none', 1200);
  }

  /* =====================================================
     9. MATH
     ===================================================== */
  function renderMath() {
    if (!window.renderMathInElement) { return setTimeout(renderMath, 200); }
    renderMathInElement(document.getElementById('problemBody'), {
      delimiters: [
        {left: '$$', right: '$$', display: true},
        {left: '$',  right: '$',  display: false},
        {left: '\\[', right: '\\]', display: true},
        {left: '\\(', right: '\\)', display: false},
      ],
      throwOnError: false,
    });
  }

  /* =====================================================
     10. UI WIRING
     ===================================================== */
  function wireUI() {
    document.querySelectorAll('.lang-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.lang-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        state.lang = tab.dataset.lang;
        if (editor) {
          monaco.editor.setModelLanguage(editor.getModel(), state.lang);
        }
        bindRoom();
      });
    });

    document.getElementById('joinRoomBtn').addEventListener('click', () => {
      const v = document.getElementById('roomInput').value.trim() || 'algo-101';
      state.room = v.replace(/[^a-z0-9-_]/gi,'-').toLowerCase();
      document.getElementById('roomInput').value = state.room;
      // Update URL
      const url = new URL(window.location);
      url.searchParams.set('room', state.room);
      window.history.replaceState({}, '', url);
      bindRoom();
      showToast(`Joined room: ${state.room}`);
    });

    document.getElementById('shareRoomBtn').addEventListener('click', () => {
      const url = new URL(window.location);
      url.searchParams.set('room', state.room);
      navigator.clipboard.writeText(url.toString());
      showToast('Link copied — share with your group');
    });

    document.getElementById('nameInput').addEventListener('input', (e) => {
      state.me.name = e.target.value.trim();
      document.getElementById('cName').placeholder = state.me.name ? `posting as ${state.me.name}` : 'Your name';
      if (presenceRef) presenceRef.update ? presenceRef.update({ name: state.me.name || 'anon' })
                                          : presenceRef.set({ name: state.me.name || 'anon', lang: state.lang, at: Date.now() });
    });

    document.getElementById('resetCodeBtn').addEventListener('click', () => {
      if (!editor) return;
      if (!confirm('Reset code to starter for everyone in this room?')) return;
      editor.setValue(STARTER_CODE[state.lang]);
    });

    document.getElementById('copyCodeBtn').addEventListener('click', () => {
      if (!editor) return;
      navigator.clipboard.writeText(editor.getValue());
      showToast('Code copied to clipboard');
    });

    document.getElementById('renderMathBtn').addEventListener('click', renderMath);

    document.getElementById('cSubmit').addEventListener('click', postCorrection);
    ['cName','cLine','cWrong','cFix'].forEach(id => {
      document.getElementById(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter') postCorrection();
      });
    });
  }

  /* =====================================================
     11. UTIL
     ===================================================== */
  function debounce(fn, ms) {
    let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }
  function escapeHtml(s) {
    return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
      .replaceAll('"','&quot;').replaceAll("'",'&#039;');
  }
  function timeAgo(ts) {
    const d = Math.max(1, Math.floor((Date.now()-ts)/1000));
    if (d < 60) return d + 's ago';
    if (d < 3600) return Math.floor(d/60) + 'm ago';
    if (d < 86400) return Math.floor(d/3600) + 'h ago';
    return new Date(ts).toLocaleDateString();
  }
  function showToast(msg) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  /* =====================================================
     12. BOOT SEQUENCE
     ===================================================== */
  async function boot() {
    wireUI();
    await Promise.all([ initDatabase(), initMonaco() ]);
    bindRoom();
    setTimeout(renderMath, 300);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
