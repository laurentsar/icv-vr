/* ICV-VR — ligne du temps en WebXR (A-Frame).
   100% local : images stockées en IndexedDB sur le casque, aucune donnée envoyée.
   - UI 2D : ajout / ordre / date des images
   - Scène VR : images alignées passé→présent ; mode "traversée" qui répète le passage
     sur la ligne (protocole ICV). */

(() => {
  'use strict';

  // ---------- Réglages persistants ----------
  const SETTINGS_KEY = 'icv_settings';
  const settings = Object.assign(
    { spacing: 2.2, speed: 0.6, height: 1.4, vignette: true },
    JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
  );
  const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  // ---------- IndexedDB ----------
  const DB_NAME = 'icv-vr', STORE = 'images';
  let _db = null;
  function db() {
    if (_db) return Promise.resolve(_db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const s = r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        s.createIndex('ord', 'ord');
      };
      r.onsuccess = () => { _db = r.result; res(_db); };
      r.onerror = () => rej(r.error);
    });
  }
  function tx(mode) { return db().then(d => d.transaction(STORE, mode).objectStore(STORE)); }
  function getAll() {
    return tx('readonly').then(s => new Promise((res, rej) => {
      const r = s.getAll();
      r.onsuccess = () => res(r.result.sort((a, b) => a.ord - b.ord));
      r.onerror = () => rej(r.error);
    }));
  }
  function put(rec) { return tx('readwrite').then(s => new Promise((res, rej) => {
    const r = s.put(rec); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  })); }
  function del(id) { return tx('readwrite').then(s => new Promise((res, rej) => {
    const r = s.delete(id); r.onsuccess = () => res(); r.onerror = () => rej(r.error);
  })); }

  // Lit un fichier image → {blob, w, h}
  function readImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => { res({ blob: file, w: im.naturalWidth, h: im.naturalHeight }); URL.revokeObjectURL(url); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image illisible')); };
      im.src = url;
    });
  }

  // ---------- UI 2D ----------
  const $ = (id) => document.getElementById(id);
  let objectURLs = [];
  const freeURLs = () => { objectURLs.forEach(URL.revokeObjectURL); objectURLs = []; };

  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
  }

  async function renderList() {
    const list = $('list'), items = await getAll();
    freeURLs();
    list.innerHTML = '';
    $('empty').style.display = items.length ? 'none' : 'block';
    $('count').textContent = items.length ? `${items.length} image${items.length > 1 ? 's' : ''}` : '';
    items.forEach((it, i) => {
      const url = URL.createObjectURL(it.blob); objectURLs.push(url);
      const li = document.createElement('li'); li.className = 'item';
      li.innerHTML = `
        <img src="${url}" alt="">
        <div class="meta">
          <input class="lbl" type="text" placeholder="Légende (ex: école primaire)" value="${(it.name || '').replace(/"/g, '&quot;')}">
          <input class="dat" type="date" value="${it.date || ''}">
        </div>
        <div class="ord">
          <button class="iconbtn up" title="Monter" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="iconbtn down" title="Descendre" ${i === items.length - 1 ? 'disabled' : ''}>▼</button>
          <button class="iconbtn del" title="Supprimer">🗑</button>
        </div>`;
      li.querySelector('.lbl').onchange = (e) => put(Object.assign(it, { name: e.target.value }));
      li.querySelector('.dat').onchange = (e) => put(Object.assign(it, { date: e.target.value }));
      li.querySelector('.del').onclick = async () => { if (confirm('Supprimer cette image ?')) { await del(it.id); renderList(); } };
      li.querySelector('.up').onclick = () => swap(items, i, i - 1);
      li.querySelector('.down').onclick = () => swap(items, i, i + 1);
      list.appendChild(li);
    });
  }

  async function swap(items, i, j) {
    const a = items[i], b = items[j];
    const o = a.ord; a.ord = b.ord; b.ord = o;
    await put(a); await put(b); renderList();
  }

  async function addFiles(files) {
    const items = await getAll();
    let ord = items.length ? Math.max(...items.map(x => x.ord)) + 1 : 0;
    for (const f of files) {
      try { const { blob, w, h } = await readImage(f);
        await put({ name: f.name.replace(/\.[^.]+$/, ''), date: '', ord: ord++, blob, w, h });
      } catch (e) { console.warn(e); toast('Image ignorée : ' + f.name); }
    }
    renderList(); toast('Image(s) ajoutée(s)');
  }

  async function sortByDate() {
    const items = await getAll();
    items.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    for (let i = 0; i < items.length; i++) { items[i].ord = i; await put(items[i]); }
    renderList(); toast('Trié par date');
  }

  // ---------- Construction de la ligne du temps 3D ----------
  let pathEndZ = -8;
  const NODE_START_Z = -4; // 1re image devant le joueur

  async function buildTimeline() {
    const tl = $('timeline'); tl.innerHTML = '';
    const items = await getAll();
    if (!items.length) { toast('Ajoute au moins une image'); return false; }
    freeURLs();
    const s = settings.spacing, H = settings.height;

    items.forEach((it, i) => {
      const z = NODE_START_Z - i * s;
      const url = URL.createObjectURL(it.blob); objectURLs.push(url);
      const ratio = (it.w && it.h) ? it.w / it.h : 1.5;
      const w = +(H * ratio).toFixed(2);

      // Cadre + image (face +Z, vers le joueur qui avance en -Z)
      const node = document.createElement('a-entity');
      node.setAttribute('position', `0 ${(H / 2 + 0.5).toFixed(2)} ${z}`);
      node.innerHTML = `
        <a-plane width="${w + 0.12}" height="${H + 0.12}" color="#0e1635"
                 material="emissive: #1c2c66; emissiveIntensity: 0.5; side: double"></a-plane>
        <a-image src="${url}" width="${w}" height="${H}" position="0 0 0.02"></a-image>
        <a-text value="${labelOf(it)}" align="center" color="#dfe7ff" width="${Math.max(2, w)}"
                position="0 ${-(H / 2 + 0.28).toFixed(2)} 0.02"></a-text>`;
      tl.appendChild(node);

      // Marqueur lumineux au sol sous chaque image
      const mk = document.createElement('a-circle');
      mk.setAttribute('rotation', '-90 0 0');
      mk.setAttribute('radius', '0.35');
      mk.setAttribute('position', `0 0.02 ${z}`);
      mk.setAttribute('material', 'color: #5b8cff; emissive: #5b8cff; emissiveIntensity: 0.6; opacity: 0.85; transparent: true');
      tl.appendChild(mk);
    });

    pathEndZ = NODE_START_Z - (items.length - 1) * s - 3;

    // Ligne lumineuse au sol passé→présent
    const path = document.createElement('a-box');
    const len = Math.abs(pathEndZ) + 1;
    path.setAttribute('depth', len.toFixed(2));
    path.setAttribute('width', '0.06'); path.setAttribute('height', '0.02');
    path.setAttribute('position', `0 0.01 ${(-len / 2 + 1).toFixed(2)}`);
    path.setAttribute('material', 'color: #7c5bff; emissive: #7c5bff; emissiveIntensity: 0.5');
    tl.appendChild(path);

    // Repères texte "Passé" / "Présent"
    addSign(tl, 'Passé', pathEndZ - 0.5);
    addSign(tl, 'Présent', 1.5);
    return true;
  }

  function labelOf(it) {
    const d = it.date ? frDate(it.date) : '';
    return [it.name, d].filter(Boolean).join('  ·  ') || ' ';
  }
  function frDate(iso) { const [y, m, d] = iso.split('-'); return d ? `${d}/${m}/${y}` : iso; }
  function addSign(parent, txt, z) {
    const e = document.createElement('a-text');
    e.setAttribute('value', txt); e.setAttribute('align', 'center');
    e.setAttribute('color', '#93a0c8'); e.setAttribute('width', '4');
    e.setAttribute('position', `0 0.05 ${z}`); e.setAttribute('rotation', '-90 0 0');
    parent.appendChild(e);
  }

  // ---------- Composant A-Frame : déplacement / traversée ICV ----------
  AFRAME.registerComponent('icv-rig', {
    init() {
      this.traversing = false;
      this.passes = 0;
      this.manual = 0;          // vitesse manuelle joystick (m/s)
      this.vig = document.getElementById('vignette');
      this.hud = document.getElementById('hud-text');
      this.updateHud('Gâchette = démarrer la traversée');

      const bind = (sel) => {
        const c = document.getElementById(sel); if (!c) return;
        c.addEventListener('triggerdown', () => this.toggle());
        c.addEventListener('abuttondown', () => this.restartPass());
        c.addEventListener('xbuttondown', () => this.restartPass());
        c.addEventListener('thumbstickmoved', (e) => { this.manual = -(e.detail.y || 0) * settings.speed * 2; });
      };
      bind('left'); bind('right');

      // Clavier pour l'aperçu hors casque
      window.addEventListener('keydown', (e) => {
        if (e.code === 'Space') { e.preventDefault(); this.toggle(); }
        if (e.key === 'r' || e.key === 'R') this.restartPass();
      });
    },
    toggle() {
      this.traversing = !this.traversing;
      this.updateHud();
      if (this.traversing && this.el.object3D.position.z <= pathEndZ) this.resetToStart();
    },
    restartPass() { this.resetToStart(); this.traversing = true; this.updateHud(); },
    resetToStart() { this.el.object3D.position.z = 0; },
    updateHud(extra) {
      const st = this.traversing ? '▶ Traversée…' : '⏸ En pause';
      this.hud.setAttribute('value', `Passage : ${this.passes}\n${st}${extra ? '\n' + extra : ''}`);
    },
    tick(time, dt) {
      if (!dt) return;
      const d = dt / 1000;
      const p = this.el.object3D.position;
      let moving = false;

      if (this.traversing) {
        p.z -= settings.speed * d;           // avance vers le passé→présent
        moving = true;
        if (p.z <= pathEndZ) {               // fin de ligne : un passage de plus
          this.passes++; this.resetToStart(); this.updateHud();
        }
      }
      if (Math.abs(this.manual) > 0.001) { p.z += this.manual * d; moving = true; }

      // Vignette de confort
      if (this.vig) {
        const target = (settings.vignette && moving) ? 0.55 : 0;
        const cur = this.vig.getAttribute('material').opacity || 0;
        const next = cur + (target - cur) * Math.min(1, d * 6);
        this.vig.setAttribute('material', 'opacity', next);
        this.vig.setAttribute('visible', next > 0.01);
      }
    }
  });

  // ---------- Bascule UI <-> scène ----------
  const scene = () => document.getElementById('scene');
  let exitBtn = null;

  function showExitButton() {
    if (exitBtn) return;
    exitBtn = document.createElement('button');
    exitBtn.textContent = '↩ Menu';
    exitBtn.className = 'btn'; exitBtn.style.cssText =
      'position:fixed;top:12px;left:12px;z-index:60';
    exitBtn.onclick = backToMenu;
    document.body.appendChild(exitBtn);
  }
  function backToMenu() {
    const sc = scene();
    if (sc.is('vr-mode')) sc.exitVR();
    sc.style.display = 'none';
    $('ui').style.display = '';
    if (exitBtn) exitBtn.style.display = 'none';
  }

  async function openScene(enterVR) {
    if (!(await buildTimeline())) return;
    $('ui').style.display = 'none';
    const sc = scene();
    sc.style.display = '';
    showExitButton(); exitBtn.style.display = '';
    // reset position du rig
    const rig = document.getElementById('rig'); rig.object3D.position.set(0, 0, 0);
    if (enterVR) {
      // enterVR() doit suivre un geste utilisateur ; si refusé, le bouton VR natif d'A-Frame reste dispo
      const go = () => { try { const p = sc.enterVR(); if (p && p.catch) p.catch(() => toast("Touchez l'icône 🥽 en bas à droite pour entrer en VR")); } catch (_) {} };
      if (sc.hasLoaded) go(); else sc.addEventListener('loaded', go, { once: true });
    }
  }

  // ---------- Init DOM ----------
  document.addEventListener('DOMContentLoaded', () => {
    scene().style.display = 'none';

    $('file').addEventListener('change', (e) => { if (e.target.files.length) addFiles([...e.target.files]); e.target.value = ''; });
    $('sortDate').onclick = sortByDate;
    $('enterVR').onclick = () => openScene(true);
    $('preview').onclick = () => openScene(false);

    // Réglages
    const wire = (id, key, out, fmt = (v) => v) => {
      const el = $(id); if (!el) return;
      const o = out && $(out);
      const set = () => { settings[key] = el.type === 'checkbox' ? el.checked : parseFloat(el.value);
        if (o) o.value = fmt(settings[key]); saveSettings(); };
      el.value = settings[key]; if (el.type === 'checkbox') el.checked = settings[key];
      if (o) o.value = fmt(settings[key]);
      el.addEventListener('input', set);
    };
    wire('setSpacing', 'spacing', 'outSpacing');
    wire('setSpeed', 'speed', 'outSpeed');
    wire('setHeight', 'height', 'outHeight');
    wire('setVignette', 'vignette');

    renderList();

    // Service worker (offline / installation PWA)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  });

})();
