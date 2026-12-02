window.claude = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/12.6.0/';
  const cfg = window.FIREBASE_CONFIG || {};

  const ready = (async () => {
    if (!cfg.projectId || !cfg.apiKey) throw new Error('firebase-config.js sem projectId/apiKey');
    const [{ initializeApp }, A, F] = await Promise.all(['firebase-app', 'firebase-auth', 'firebase-firestore'].map(m => import(SDK + m + '.js')));
    const app = initializeApp(cfg);
    const auth = A.getAuth(app);
    const fs = F.getFirestore(app);
    const current = await new Promise(res => { const off = A.onAuthStateChanged(auth, u => { off(); res(u); }); });
    const me = current || (await A.signInAnonymously(auth)).user;
    let owner = false;
    if (!me.isAnonymous) { try { owner = (await F.getDoc(F.doc(fs, 'owners', me.uid))).exists(); } catch (e) {} }

    const wrap = s => ({ id: s.id, exists: s.exists(), data: () => s.data() });
    const db = {
      doc: p => ({
        set: d => F.setDoc(F.doc(fs, p), d),
        onSnapshot: (cb, err) => F.onSnapshot(F.doc(fs, p), s => cb(wrap(s)), err)
      }),
      collection: p => ({
        onSnapshot: (cb, err) => F.onSnapshot(F.collection(fs, p), s => cb({ docs: s.docs.map(wrap) }), err)
      })
    };
    const user = { isOwner: async () => owner, id: async () => me.uid };

    let room = null;
    const getRoom = () => room || (room = (() => {
      const ref = F.doc(fs, 'presence', me.uid);
      let mine = { mode: 'livre' }, raw = [], peers = [];
      const subs = [];
      const beat = () => F.setDoc(ref, { mode: mine.mode, at: Date.now() }).catch(() => {});
      const emit = () => {
        const since = Date.now() - 60000;
        peers = raw.filter(p => p.at > since).map(p => ({ isMe: p.id === me.uid, presence: { mode: p.mode } }));
        subs.forEach(f => f(peers));
      };
      F.onSnapshot(F.collection(fs, 'presence'), s => { raw = s.docs.map(d => ({ id: d.id, ...d.data() })); emit(); }, () => {});
      setInterval(() => { beat(); emit(); }, 20000);
      addEventListener('pagehide', () => { F.deleteDoc(ref).catch(() => {}); });
      return {
        presence: p => { mine = { mode: (p && p.mode) || 'livre' }; return beat(); },
        onPeers: f => { subs.push(f); f(peers); },
        peers: () => peers
      };
    })());

    return { A, F, auth, fs, me, owner, db, user, getRoom };
  })();

  ready.then(loginPanel, e => console.warn('Firebase indisponível, seguindo local:', e && e.message));

  function loginPanel(c){
    if (!new URLSearchParams(location.search).has('entrar')) return;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;bottom:64px;z-index:9999;display:flex;gap:8px;align-items:center;flex-wrap:wrap;max-width:min(520px,90vw);padding:10px 12px;border-radius:10px;background:#141b2e;color:#dbe5f4;font:13px/1.4 Inter,system-ui,sans-serif;box-shadow:0 6px 24px #0008';
    const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.cssText = 'font:inherit;padding:6px 10px;border-radius:8px;border:1px solid #33405e;background:#1d2742;color:inherit;cursor:pointer'; b.onclick = fn; return b; };
    const text = t => { const s = document.createElement('span'); s.textContent = t; return s; };
    const reload = () => location.replace(location.pathname + location.hash);
    const signOut = () => c.A.signOut(c.auth).then(reload);

    if (c.me.isAnonymous) {
      box.append(btn('Entrar com Google', () => c.A.signInWithPopup(c.auth, new c.A.GoogleAuthProvider()).then(reload, e => alert('Login não concluído: ' + e.message))));
    } else if (!c.owner) {
      box.append(text(`Conta sem permissão de apresentador. UID: ${c.me.uid}`), btn('Sair', signOut));
    } else {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'application/json,.json'; input.hidden = true;
      input.onchange = async () => {
        try {
          const data = JSON.parse(await input.files[0].text());
          if (!data || !Array.isArray(data.list)) throw new Error('o arquivo precisa ter { "list": [...] }');
          await c.F.setDoc(c.F.doc(c.fs, 'notes/all'), { list: data.list.map(x => typeof x === 'string' ? x : '') });
          alert(`Notas enviadas: ${data.list.length} slides.`);
        } catch (e) { alert('Não deu para enviar as notas: ' + e.message); }
        input.value = '';
      };
      box.append(text(`Apresentador: ${c.me.displayName || c.me.email || c.me.uid}`), btn('Enviar notas (notas.json)', () => input.click()), btn('Sair', signOut), input);
    }
    document.body.append(box);
  }

  return {
    use: n => ready.then(c => n === 'db' ? c.db : n === 'user' ? c.user : n === 'room' ? c.getRoom() : null, () => null)
  };
})();
