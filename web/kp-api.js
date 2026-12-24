/* ============================================================
   KiposPro — αντάπτορας για την έκδοση GitHub Pages
   Μιμείται το google.script.run, ώστε ο κώδικας της εφαρμογής
   να μένει ίδιος. Προσθέτει:
   • επικοινωνία με το Apps Script μέσω doPost
   • τοπικό αντίγραφο δεδομένων για άνοιγμα χωρίς σήμα
   • ουρά αλλαγών που στέλνονται μόλις βρεθεί σήμα
   ============================================================ */
(function () {
  var API_URL = 'https://script.google.com/macros/s/AKfycbxAM8SSO5C7OL7dbaGApmaRKLSoBXduLZ1ejZK-h6T53Wj7qgPf8FN1RLjr5aa4l6OSmg/exec';

  var LS_TOKEN = 'kp_api_token', LS_CACHE = 'kp_cache_v1', LS_QUEUE = 'kp_queue_v1', LS_LOGIN = 'kp_last_login';
  var DATA_KEYS = ['clients','ektas','incomes','expenses','appointments','docs','supply','offers','visits','receipts','reports','schedule'];

  // Χρειάζονται πάντα σήμα — δεν μπαίνουν σε ουρά
  var ONLINE_ONLY = {
    uploadPhoto:1, uploadDocFile:1, getClientPhotos:1, getDocsFolderUrl:1,
    createQuotePdf:1, createReceipt:1, sendReceiptEmail:1, getNextReceiptNumber:1,
    getDrivingKm:1, getPortalLink:1, portal_link:1, loadDesigns:1, resolveReport:1,
    prosf_init:1, prosf_savePdf:1, prosf_catGet:1,
    mydata_summary:1, mydata_setExcluded:1, rem_list:1, viva_summary:1, createWorkReport:1, getStagePhotos:1, uploadStagePhoto:1, getJobPhotos:1, uploadJobPhoto:1,
    getOfferPhotos:1, uploadOfferPhoto:1, kpBackupInfo:1,
    portal_setBal:1,
    saveDesign3D:1, loadDesign3D:1, listDesigns3D:1, deleteDesign3D:1,
    /* καταγραφή GPS: κατευθείαν, χωρίς ουρά — δεν πρέπει να καθυστερούν τον συγχρονισμό */
    pfDaySync:1, pfLiveSet:1, geocodeClients:1
  };
  var SLOW = { saveDesign3D:1, loadDesign3D:1, createWorkReport:1, mydata_summary:1, uploadStagePhoto:1, uploadOfferPhoto:1, uploadJobPhoto:1, uploadPhoto:1, uploadDocFile:1, createQuotePdf:1, createReceipt:1, sendReceiptEmail:1, loadAll:1, prosf_savePdf:1 };

  var KP_VERSION = '2026-12-24d';
  window.KP_WEB = true;
  window.KP_VERSION = KP_VERSION;

  function ls(k, v) {
    try {
      if (v === undefined) { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; }
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
    return null;
  }
  var DEV0 = localStorage.getItem('kp_dev') || (function () { var d = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('kp_dev', d); } catch (e) {} return d; })();
  /* κάθε παράθυρο/καρτέλα μετράει σαν ξεχωριστή συσκευή — αλλιώς δύο παράθυρα στον ίδιο υπολογιστή δεν «βλέπουν» το ένα το άλλο */
  var DEV = (function () { var t = ''; try { t = sessionStorage.getItem('kp_tab'); if (!t) { t = Math.random().toString(36).slice(2, 6); sessionStorage.setItem('kp_tab', t); } } catch (e) {} return t ? DEV0.slice(0, 16) + '.' + t : DEV0; })();
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function netErr(msg) { var e = new Error(msg || 'Χωρίς σύνδεση'); e.network = true; return e; }

  /* ---------- δίκτυο ---------- */
  function kpLog(msg) {
    try {
      var L = ls('kp_log') || [];
      L.push(new Date().toLocaleTimeString('el-GR') + ' ' + msg);
      ls('kp_log', L.slice(-40));
    } catch (e) {}
  }
  window.kpLog = kpLog;

  function post1(fn, args, opId) {
    var tStart = Date.now();
    if (fn === 'loginWithEmail' || fn === 'loadAll') kpLog('→ ' + fn);
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, SLOW[fn] ? 120000 : (fn === 'ping' ? 12000 : 45000));
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: fn, args: args, token: ls(LS_TOKEN) || '', opId: opId || '', dev: DEV }),
      redirect: 'follow',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      return r.text().then(function (txt) {
        if (fn === 'loginWithEmail' || fn === 'loadAll') kpLog('← ' + fn + ' ' + (Date.now() - tStart) + 'ms · ' + Math.round(txt.length / 1024) + 'KB');
        try { return JSON.parse(txt); }
        catch (e) {
          var clean = String(txt || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
          var er = new Error('Η Google απάντησε με σφάλμα (' + r.status + '): ' + (clean || 'κενή απάντηση'));
          er.server = true; throw er;
        }
      });
    }, function (e) {
      clearTimeout(timer);
      throw netErr(e && e.name === 'AbortError' ? 'Αργή απάντηση — λήξη χρόνου' : 'Χωρίς σύνδεση' + (e && e.message ? ' (' + e.message + ')' : ''));
    });
  }

  // Ξαναδοκιμάζει μέχρι 2 φορές — το Apps Script έχει συχνά προσωρινά σφάλματα
  function post(fn, args, opId) {
    var tries = 0;
    function attempt() {
      tries++;
      return post1(fn, args, opId).then(function (res) {
        if (tries > 1) kpLog('✓ ' + fn + ' πέρασε στην ' + tries + 'η προσπάθεια');
        return res;
      }, function (e) {
        kpLog('✗ ' + fn + ' #' + tries + ': ' + e.message);
        if (tries < 3) return new Promise(function (ok) { setTimeout(ok, tries * 1500); }).then(attempt);
        throw e;
      });
    }
    return attempt();
  }

  // Νέο κλειδί με τα αποθηκευμένα στοιχεία, αν έληξε
  var _reauth = null;
  function reauth() {
    if (_reauth) return _reauth;
    var em = localStorage.getItem('kipospro_email'), pn = localStorage.getItem('kipospro_pin');
    if (!em || !pn) return Promise.reject(new Error('Συνδεθείτε ξανά'));
    _reauth = post('loginWithEmail', [em, pn]).then(function (res) {
      _reauth = null;
      if (res && res.ok && res.result && res.result.success && res.result.apiToken) {
        ls(LS_TOKEN, res.result.apiToken); return true;
      }
      throw new Error('Συνδεθείτε ξανά');
    }, function (e) { _reauth = null; throw e; });
    return _reauth;
  }

  function call(fn, args, opId) {
    return post(fn, args, opId).then(function (res) {
      if (res && res.auth === false) {
        return reauth().then(function () { return post(fn, args, opId); });
      }
      return res;
    }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.error) || 'Σφάλμα');
      return res.result;
    });
  }

  /* ---------- τοπικό αντίγραφο (IndexedDB — χωράει πολύ περισσότερα από το localStorage) ---------- */
  var _db = null, _mem = undefined;
  function db() {
    if (_db) return _db;
    _db = new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('no idb'));
      var r = indexedDB.open('kipospro', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return _db;
  }
  function idbGet(k) {
    return db().then(function (d) {
      return new Promise(function (res) {
        var q = d.transaction('kv', 'readonly').objectStore('kv').get(k);
        q.onsuccess = function () { res(q.result); };
        q.onerror = function () { res(undefined); };
      });
    }).catch(function () { return undefined; });
  }
  function idbSet(k, v) {
    return db().then(function (d) {
      return new Promise(function (res) {
        var tx = d.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(v, k);
        tx.oncomplete = function () { res(true); };
        tx.onerror = tx.onabort = function () { kpLog('✗ αποθήκευση αντιγράφου: ' + (tx.error && tx.error.message)); res(false); };
      });
    }).catch(function (e) { kpLog('✗ IndexedDB: ' + (e && e.message)); return false; });
  }
  function getCache() {
    if (_mem !== undefined) return Promise.resolve(_mem);
    return idbGet('cache').then(function (c) {
      if (!c) { var old = ls(LS_CACHE); if (old) { c = old; ls(LS_CACHE, null); idbSet('cache', c); } }
      _mem = c || null; return _mem;
    });
  }
  getCache();   // ξεκινά να διαβάζει από νωρίς

  var _snapT = null;
  function snapshotSoon() {
    clearTimeout(_snapT);
    _snapT = setTimeout(snapshot, 400);
  }
  function snapshot() {
    var em = window._kpEmail || localStorage.getItem('kipospro_email') || '';
    if (!em || !_mem || _mem.email !== em) return;
    var data = {};
    for (var k0 in _mem.data) data[k0] = _mem.data[k0];
    DATA_KEYS.forEach(function (k) {
      if (Array.isArray(window[k])) { try { data[k] = JSON.parse(JSON.stringify(window[k])); } catch (e) {} }
    });
    _mem = { email: em, data: data, savedAt: Date.now() };
    idbSet('cache', _mem);
  }
  function storeLoadAll(email, raw) {
    try {
      var data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!data || data.error) return;
      _mem = { email: email, data: data, savedAt: Date.now() };
      var size = typeof raw === 'string' ? raw.length : 0;
      idbSet('cache', _mem).then(function (okk) { kpLog((okk ? '✓' : '✗') + ' αντίγραφο αποθηκεύτηκε' + (size ? ' (' + Math.round(size / 1024) + ' KB)' : '')); });
    } catch (e) { kpLog('✗ storeLoadAll: ' + e.message); }
  }

  /* ---------- ουρά ---------- */
  var _pending = {};          // opId -> {ok, fail, user}
  var _flushing = false;

  function queue() { var q = ls(LS_QUEUE) || []; var c = q.filter(function (x) { return !ONLINE_ONLY[x.fn]; }); if (c.length !== q.length) ls(LS_QUEUE, c); return c; }
  function setQueue(q) { ls(LS_QUEUE, q); badge(); }

  function enqueue(fn, args) {
    var op = { opId: uid(), fn: fn, args: args, t: Date.now() };
    var q = queue(); q.push(op); setQueue(q);
    return op;
  }

  var _flushP = null, _noBatch = false;
  function flush() {
    if (_flushing && _flushP) return _flushP;
    var q = queue();
    if (!q.length) return Promise.resolve();
    _flushing = true; badge();
    var synced = 0;
    function done(op, result) {
      setQueue(queue().filter(function (x) { return x.opId !== op.opId; }));
      synced++;
      var cb = _pending[op.opId]; delete _pending[op.opId];
      if (cb && cb.ok) try { cb.ok(result, cb.user); } catch (e) {}
    }
    function rejected(op, err) {
      // σφάλμα εφαρμογής: η αλλαγή απορρίφθηκε — τη βγάζουμε για να μην κολλήσει η ουρά
      setQueue(queue().filter(function (x) { return x.opId !== op.opId; }));
      var cb = _pending[op.opId]; delete _pending[op.opId];
      if (cb && cb.fail) try { cb.fail(err, cb.user); } catch (e) {}
      else kpNote('⚠ Δεν αποθηκεύτηκε: ' + op.fn + ' — ' + err.message, true);
    }
    function one() {
      var q2 = queue();
      if (!q2.length) return Promise.resolve();
      var op = q2[0];
      return call(op.fn, op.args, op.opId).then(function (result) {
        done(op, result); return next();
      }, function (err) {
        if (err && err.server) {
          // Αν η ίδια αλλαγή αποτυγχάνει ξανά και ξανά, μην μπλοκάρει για πάντα τις υπόλοιπες
          var qq = queue(); if (qq[0] && qq[0].opId === op.opId) { qq[0].tries = (qq[0].tries || 0) + 1; setQueue(qq);
            if (qq[0].tries >= 4) { kpLog('✗ πετάχτηκε μετά από 4 προσπάθειες: ' + op.fn); rejected(op, err); return next(); } }
        }
        if (err && (err.network || err.server)) throw err;
        rejected(op, err); return next();
      });
    }
    // Όλες οι αλλαγές σε ένα αίτημα (έως 25) — πολύ πιο γρήγορο από μία-μία
    function next() {
      var q2 = queue();
      if (!q2.length) return Promise.resolve();
      if (q2.length === 1 || _noBatch) return one();
      var ops = q2.slice(0, 25);
      var t0 = Date.now();
      return call('batch', [ops.map(function (o) { return { fn: o.fn, args: o.args, opId: o.opId }; })]).then(function (results) {
        kpLog('batch ' + ops.length + ' σε ' + (Date.now() - t0) + 'ms');
        if (!Array.isArray(results)) throw new Error('batch');
        ops.forEach(function (op, i) {
          var r = results[i] || {};
          if (r.ok) done(op, r.result);
          else rejected(op, new Error(r.error || 'Σφάλμα'));
        });
        return next();
      }, function (err) {
        if (err && (err.network || err.server)) throw err;
        // Το Code-api δεν έχει ακόμα batch — συνεχίζουμε μία-μία
        _noBatch = true; kpLog('batch μη διαθέσιμο: ' + err.message);
        return one();
      });
    }
    _flushP = next().then(function () {
      _flushing = false; _flushP = null; badge();
      if (synced) { try { localStorage.setItem('kp_bump', String(Date.now())); } catch (e) {} }
      if (synced && _wasQueued && !queue().length) { _wasQueued = false; kpNote('✓ Συγχρονίστηκαν ' + synced + ' αλλαγ' + (synced === 1 ? 'ή' : 'ές')); }
    }, function (e) { _flushing = false; _flushP = null; badge(); if (e && e.network) suspectOffline(); });
    return _flushP;
  }

  /* ---------- δρομολόγηση κλήσεων ---------- */
  function run(fn, args, ok, fail, user) {
    ok = ok || function () {}; 
    var failCb = fail || function (e) { console.warn('[KP]', fn, e && e.message); };

    if (fn === 'loginWithEmail') {
      var em = String(args[0] || '').toLowerCase().trim();
      var last0 = ls(LS_LOGIN);
      var fast = last0 && last0.email === em && last0.pin === String(args[1] || '') && ls(LS_TOKEN);
      if (fast) {
        // Άμεση είσοδος — ο έλεγχος συνδρομής γίνεται στο παρασκήνιο
        ok(last0.result, user);
        call(fn, args).then(function (r) {
          if (r && r.success) {
            if (r.apiToken) ls(LS_TOKEN, r.apiToken);
            var c2 = {}; for (var k2 in r) if (k2 !== 'apiToken') c2[k2] = r[k2];
            ls(LS_LOGIN, { email: em, pin: String(args[1] || ''), result: c2 });
            setOffline(false);
          } else if (r && r.success === false) {
            // λήξη / απενεργοποίηση / άλλαξε το PIN
            ls(LS_LOGIN, null); ls(LS_TOKEN, null);
            localStorage.removeItem('kipospro_email'); localStorage.removeItem('kipospro_pin');
            alert(r.error || 'Συνδεθείτε ξανά');
            location.reload();
          }
        }, function (e) { if (e.network) suspectOffline(); });
        return;
      }
      var tL = Date.now();
      call(fn, args).then(function (r) {
        kpLog('login ' + (Date.now() - tL) + 'ms');
        if (r && r.success) {
          if (r.apiToken) ls(LS_TOKEN, r.apiToken);
          var copy = {}; for (var k in r) if (k !== 'apiToken') copy[k] = r[k];
          ls(LS_LOGIN, { email: em, pin: String(args[1] || ''), result: copy });
        }
        ok(r, user);
      }, function (e) {
        var last = ls(LS_LOGIN);
        if ((e.network || e.server) && last && last.email === em && last.pin === String(args[1] || '')) {
          (e.network ? suspectOffline() : 0); ok(last.result, user);
        } else failCb(e, user);
      });
      return;
    }

    if (fn === 'loadAll') {
      var email = args[0];
      _lastLoad = { args: args, ok: ok, user: user, at: Date.now() };
      var t0 = Date.now();
      getCache().then(function (C) {
        var mine = C && C.email === email ? C : null;
        kpLog('αντίγραφο: ' + (mine ? 'ναι (' + Math.round((Date.now() - (mine.savedAt || 0)) / 60000) + ' λεπτά)' : 'όχι') + ' · ' + (Date.now() - t0) + 'ms');
        if (mine) {
          // Δείξε το αντίγραφο αμέσως, φέρε τα νέα στο παρασκήνιο
          ok(mine.data, user);
          _refreshing = true; _showSync = true; badge();
          var stamp0 = 0;
          post1('kpStamp', []).then(function (r) { if (r && r.ok) stamp0 = otherMax(r.result || {}); }, function () {})
          .then(function () { return flush(); }).then(function () {
            var t1 = Date.now();
            return call('loadAll', args).then(function (raw) { kpLog('loadAll ' + (Date.now() - t1) + 'ms'); return raw; });
          }).then(function (raw) {
            _refreshing = false; _showSync = false; _lastFull = Date.now(); _lastLoad.at = Date.now(); badge();
            if (stamp0) setSeen(Math.max(_seenOther, stamp0));
            setOffline(false);
            storeLoadAll(email, raw);
            applyWhenFree(raw, { ok: ok, user: user }, false);
          }, function (e) {
            _refreshing = false; _showSync = false; badge();
            if (e.network) suspectOffline();
            else if (e.server) kpNote('⚠ Η Google δεν απάντησε — δείχνω τα αποθηκευμένα', true);
          });
          return;
        }
        flush().then(function () {
          var t1 = Date.now();
          return call('loadAll', args).then(function (raw) { kpLog('loadAll ' + (Date.now() - t1) + 'ms'); return raw; });
        }).then(function (raw) {
          _lastFull = Date.now();
          setOffline(false);
          storeLoadAll(email, raw);
          ok(raw, user);
        }, function (e) { failCb(e, user); });
      });
      return;
    }

    if (ONLINE_ONLY[fn]) {
      call(fn, args).then(function (r) { setOffline(false); ok(r, user); }, function (e) {
        if (e.network) { suspectOffline(); failCb(new Error('Χρειάζεται σύνδεση στο internet'), user); }
        else failCb(e, user);
      });
      return;
    }

    // Αλλαγές δεδομένων: ουρά
    var op = enqueue(fn, args);
    snapshotSoon();
    if (isOffline()) {
      ok({ success: true, queued: true }, user);
      scheduleRetry();
      return;
    }
    _pending[op.opId] = { ok: ok, fail: fail, user: user };
    // Αν δεν απαντήσει γρήγορα, θεωρούμε ότι πέρασε — η ουρά θα το ολοκληρώσει
    var t = setTimeout(function () {
      var cb = _pending[op.opId];
      if (cb) { delete _pending[op.opId]; try { cb.ok({ success: true, queued: true }, cb.user); } catch (e) {} }
    }, 8000);
    flush().then(function () {
      clearTimeout(t);
      if (queue().some(function (x) { return x.opId === op.opId; })) {
        var cb = _pending[op.opId];
        if (cb) { delete _pending[op.opId]; try { cb.ok({ success: true, queued: true }, cb.user); } catch (e) {} }
        suspectOffline(); scheduleRetry();
      } else setOffline(false);
    });
  }

  function runner(ok, fail, user) {
    var base = {
      withSuccessHandler: function (h) { return runner(h, fail, user); },
      withFailureHandler: function (h) { return runner(ok, h, user); },
      withUserObject: function (o) { return runner(ok, fail, o); }
    };
    return new Proxy(base, {
      get: function (t, k) {
        if (k in t) return t[k];
        if (typeof k !== 'string' || k === 'then') return undefined;
        return function () { run(k, Array.prototype.slice.call(arguments), ok, fail, user); };
      }
    });
  }

  window.google = window.google || {};
  window.google.script = window.google.script || {};
  Object.defineProperty(window.google.script, 'run', { get: function () { return runner(); }, configurable: true });

  /* ---------- αυτόματη ανανέωση ---------- */
  // Κάθε 30" ρωτάει τη Google (γρήγορα) αν άλλαξε κάτι από ΑΛΛΗ συσκευή.
  // Μόνο τότε φέρνει όλα τα δεδομένα. Επίσης αμέσως όταν γυρνάς στην εφαρμογή.
  var _lastLoad = null, _refreshing = false, _seenOther = Number(localStorage.getItem('kp_seen_other') || 0);
  var _noStamp = false, _stampBusy = false, _lastFull = 0, _deferT = null, _showSync = false;

  function otherMax(map) {
    var mx = 0; for (var k in map) if (k !== DEV && Number(map[k]) > mx) mx = Number(map[k]); return mx;
  }
  function setSeen(v) { _seenOther = v; try { localStorage.setItem('kp_seen_other', String(v)); } catch (e) {} }

  function applyWhenFree(raw, L, note) {
    clearTimeout(_deferT);
    if (SD_busy()) { _deferT = setTimeout(function () { applyWhenFree(raw, L, note); }, 1500); return; }
    if (queue().length) return;           // τοπικές αλλαγές περιμένουν — θα έρθουν στην επόμενη ανανέωση
    L.ok(raw, L.user);
    if (note) kpNote('✓ Ενημερώθηκε από άλλη συσκευή');
  }

  function refresh(why, force, fromOther) {
    if (!_lastLoad || _refreshing) return Promise.resolve(false);
    if (_offline && !force) return Promise.resolve(false);
    if (document.visibilityState === 'hidden') return Promise.resolve(false);
    if (!force && Date.now() - _lastLoad.at < 20000) return Promise.resolve(false);
    _refreshing = true;
    var L = _lastLoad, stampBefore = fromOther || 0;
    if (fromOther) { _showSync = true; badge(); }
    var t1 = Date.now();
    return flush().then(function () {
      if (queue().length) throw new Error('queue');
      return call('loadAll', L.args);
    }).then(function (raw) {
      _refreshing = false; _showSync = false; badge();
      L.at = Date.now(); _lastFull = Date.now();
      if (stampBefore) setSeen(Math.max(_seenOther, stampBefore));
      storeLoadAll(L.args[0], raw);
      kpLog('ανανέωση (' + why + ') ' + (Date.now() - t1) + 'ms');
      setOffline(false);
      applyWhenFree(raw, L, !!fromOther);
      return true;
    }, function (e) {
      _refreshing = false; _showSync = false; badge();
      if (e && e.network) suspectOffline();
      return false;
    });
  }
  window.kpRefresh = function () { return refresh('χειροκίνητα', true); };

  function checkStamp(why) {
    if (!_lastLoad || _refreshing || _stampBusy || _offline) return;
    if (document.visibilityState === 'hidden') return;
    if (_noStamp) { if (Date.now() - _lastFull > 180000) refresh(why); return; }
    _stampBusy = true;
    post1('kpStamp', []).then(function (res) {
      _stampBusy = false;
      if (res && res.ok === false && !res.auth) { _noStamp = true; kpLog('kpStamp μη διαθέσιμο — ανανέωση κάθε 3 λεπτά'); return; }
      if (!res || !res.ok) return;
      var other = otherMax(res.result || {});
      if (other > _seenOther) { kpLog('αλλαγή από άλλη συσκευή (' + why + ')'); refresh('άλλη συσκευή', true, other); }
      else if (Date.now() - _lastFull > 900000) refresh('15 λεπτά');      // ασφάλεια: πλήρης ανανέωση κάθε 15'
    }, function () { _stampBusy = false; });
  }

  // μην ξαναζωγραφίζεις την οθόνη ενώ ο χρήστης σέρνει κάρτα, γράφει ή έχει ανοιχτό παράθυρο
  function SD_busy() {
    try {
      if (window.SD && (window.SD.on || window.SD.t)) return true;
      var a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && a.type !== 'search' && a.id !== 'pelat-s') return true;
      if (document.querySelector('#modal-bg.open')) return true;
    } catch (e) {}
    return false;
  }
  setInterval(function () { checkStamp('χρόνος'); }, 15000);
  /* άλλο παράθυρο στον ίδιο υπολογιστή/browser μόλις αποθήκευσε: έλεγχος αμέσως */
  window.addEventListener('storage', function (e) { if (e.key === 'kp_bump') setTimeout(function () { checkStamp('άλλο παράθυρο'); }, 1200); });
  window.addEventListener('focus', function () { checkStamp('επιστροφή'); });
  window.addEventListener('pageshow', function () { checkStamp('επιστροφή'); });

  /* ---------- τράβηγμα προς τα κάτω για ανανέωση ---------- */
  (function () {
    var y0 = null, x0 = 0, dy = 0, armed = false, busy = false, ind = null;
    var TH = 75;
    function el() {
      if (ind) return ind;
      ind = document.createElement('div');
      ind.style.cssText = 'position:fixed;left:50%;top:0;z-index:99998;width:38px;height:38px;margin-left:-19px;border-radius:50%;'
        + 'background:#fff;box-shadow:0 3px 12px rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;'
        + 'font:700 18px/1 system-ui;color:#17624A;transform:translateY(-50px);opacity:0;pointer-events:none;transition:none';
      ind.textContent = '↻';
      document.body.appendChild(ind);
      return ind;
    }
    function blocked(t) {
      if (busy) return true;
      if (window.SD && (window.SD.on || window.SD.t)) return true;
      if (document.querySelector('#modal-bg.open, #kp-login')) return true;
      var sb = document.querySelector('.sb.open, #sb.open'); if (sb) return true;
      for (var n = t; n && n !== document.body; n = n.parentElement) {
        if (n.scrollTop > 0) return true;
        if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT') return true;
      }
      return (window.scrollY || document.documentElement.scrollTop || 0) > 0;
    }
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || blocked(e.target)) { y0 = null; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; armed = false;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (y0 === null) return;
      if (window.SD && window.SD.on) { reset(); return; }
      var t = e.touches[0];
      dy = t.clientY - y0;
      if (dy <= 0 || Math.abs(t.clientX - x0) > dy) { if (dy < -5) reset(); return; }
      var pull = Math.min(dy * 0.5, 110);
      var i = el();
      i.style.transition = 'none';
      i.style.opacity = String(Math.min(1, pull / 40));
      i.style.transform = 'translateY(' + (pull - 40) + 'px) rotate(' + (pull * 3) + 'deg)';
      armed = dy * 0.5 >= TH * 0.6 + 20;
      i.style.color = armed ? '#fff' : '#17624A';
      i.style.background = armed ? '#17624A' : '#fff';
    }, { passive: true });
    function reset() {
      y0 = null; armed = false;
      if (!ind) return;
      ind.style.transition = 'transform .25s, opacity .25s';
      ind.style.transform = 'translateY(-50px)'; ind.style.opacity = '0';
    }
    document.addEventListener('touchend', function () {
      if (y0 === null) return;
      if (!armed) { reset(); return; }
      y0 = null; busy = true;
      var i = el(), r = 0;
      i.style.transition = 'transform .2s';
      i.style.transform = 'translateY(24px)';
      var spin = setInterval(function () { r += 30; i.style.transform = 'translateY(24px) rotate(' + r + 'deg)'; }, 40);
      var t0 = Date.now();
      refresh('τράβηγμα', true).then(function (okk) {
        var wait = Math.max(0, 500 - (Date.now() - t0));
        setTimeout(function () {
          clearInterval(spin); busy = false;
          i.style.background = '#17624A'; i.style.color = '#fff';
          reset();
          kpNote(okk ? '✓ Ενημερώθηκε' : (_offline ? '⚡ Χωρίς σήμα — δείχνω τα αποθηκευμένα' : '⚠ Δεν ήρθαν νέα δεδομένα'), !okk);
        }, wait);
      });
    });
    document.addEventListener('touchcancel', reset);
  })();

  /* ---------- κατάσταση σήματος ---------- */
  var _offline = false;
  function isOffline() { return _offline; }
  function setOffline(v) { if (_offline !== v) { _offline = v; badge(); if (!v) flush(); } }

  // Δείχνει «Χωρίς σήμα» μόνο αν επιβεβαιωθεί με γρήγορο ping.
  // Στο iPhone τα αιτήματα κόβονται όταν βγαίνεις από την εφαρμογή — αυτά δεν μετράνε.
  var _checking = null;
  function suspectOffline() {
    if (_offline || _checking) return;
    if (document.visibilityState === 'hidden') return;
    _checking = post1('ping', []).then(function () {
      _checking = null; setOffline(false);
    }, function (e) {
      _checking = null;
      if (document.visibilityState === 'hidden') return;
      if (e && e.network) { setOffline(true); scheduleRetry(); }
    });
  }

  var _retryT = null;
  function scheduleRetry() {
    if (_retryT) return;
    _retryT = setTimeout(function () {
      _retryT = null;
      if (!queue().length) return;
      post1('ping', []).then(function () { setOffline(false); flush(); }, function () { scheduleRetry(); });
    }, 20000);
  }

  window.addEventListener('online', function () { setOffline(false); flush(); });
  window.addEventListener('offline', function () { suspectOffline(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { setTimeout(function () { checkStamp('επιστροφή'); }, 300); if (_offline) post1('ping', []).then(function () { setOffline(false); }, function () {}); else if (queue().length) flush(); }
    if (document.visibilityState === 'hidden') snapshot();
  });
  window.addEventListener('pagehide', snapshot);

  /* ---------- ένδειξη ---------- */
  var _pill = null, _noteT = null;
  function pill() {
    if (_pill || !document.body) return _pill;
    _pill = document.createElement('div');
    _pill.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 8px);'
      + 'z-index:99999;padding:7px 14px;border-radius:999px;font:600 12.5px/1.2 Inter,system-ui,sans-serif;'
      + 'box-shadow:0 4px 14px rgba(0,0,0,.18);display:none;align-items:center;gap:6px;white-space:nowrap;pointer-events:auto;cursor:pointer';
    _pill.onclick = function () { flush(); };
    document.body.appendChild(_pill);
    return _pill;
  }
  var _slowT = null, _wasQueued = false;
  function badge() {
    var p = pill(); if (!p) return;
    if (_noteT) return;
    var n = queue().length;
    if (n) _wasQueued = _wasQueued || _offline;
    if (_offline) {
      clearTimeout(_slowT); _slowT = null;
      p.style.background = '#3a3a3a'; p.style.color = '#fff';
      p.textContent = '⚡ Χωρίς σήμα' + (n ? ' · ' + n + ' σε αναμονή' : '');
      p.style.display = 'flex';
    } else if (n) {
      // Κανονική αποθήκευση: δεν δείχνουμε τίποτα, εκτός αν κολλήσει > 5s
      if (p.style.display !== 'flex' && !_slowT) {
        _slowT = setTimeout(function () {
          _slowT = null;
          if (!queue().length || _offline || _noteT) return;
          _wasQueued = true;
          p.style.background = '#FFF4DB'; p.style.color = '#7A5200';
          p.textContent = '↻ ' + queue().length + ' σε αναμονή';
          p.style.display = 'flex';
        }, 10000);
      } else if (p.style.display === 'flex') {
        p.textContent = '↻ ' + n + ' σε αναμονή';
      }
    } else if (_showSync) {
      clearTimeout(_slowT); _slowT = null;
      p.style.background = '#EEF3F0'; p.style.color = '#17624A';
      p.textContent = '↻ Ενημέρωση δεδομένων…';
      p.style.display = 'flex';
    } else {
      clearTimeout(_slowT); _slowT = null;
      p.style.display = 'none';
    }
  }
  function kpNote(msg, bad) {
    var p = pill(); if (!p) return;
    clearTimeout(_noteT);
    p.style.background = bad ? '#FDE2E2' : '#DDF3E6'; p.style.color = bad ? '#8A1C1C' : '#14532D';
    p.textContent = msg; p.style.display = 'flex';
    _noteT = setTimeout(function () { _noteT = null; badge(); }, bad ? 6000 : 2500);
  }
  function showDiag() {
      var L = ls('kp_log') || [];
      var head = 'KiposPro ' + KP_VERSION + '\n\nΤελευταία γεγονότα:\n' + (L.length ? L.slice(-10).join('\n') : '(κανένα)') + '\n\nΣε αναμονή: ' + queue().length + (queue().length ? ' (' + queue().map(function (o) { return o.fn.replace(/^save/, ''); }).slice(0, 6).join(', ') + ')' : '') + '\nΛειτουργία: ' + ((window.navigator.standalone || matchMedia('(display-mode: standalone)').matches) ? 'εικονίδιο' : 'browser');
      var res = [];
      function probe(label, opts) {
        var t = Date.now();
        var ctrl = new AbortController();
        var to = setTimeout(function () { ctrl.abort(); }, 20000);
        opts.signal = ctrl.signal;
        return fetch(API_URL, opts).then(function (r) {
          return r.text().then(function (x) { clearTimeout(to); res.push('✓ ' + label + ': ' + (Date.now() - t) + 'ms · ' + r.status + ' · ' + (r.redirected ? 'redir' : 'direct') + ' · ' + x.slice(0, 40)); });
        }, function (e) { clearTimeout(to); res.push('✗ ' + label + ': ' + (Date.now() - t) + 'ms · ' + (e.name || '') + ' ' + (e.message || '')); });
      }
      var body = JSON.stringify({ fn: 'ping', args: [] });
      kpNote('⏳ Δοκιμή σύνδεσης… (έως 1 λεπτό)');
      probe('POST text/plain', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body, redirect: 'follow', cache: 'no-store' })
        .then(function () { return probe('POST χωρίς header', { method: 'POST', body: body, redirect: 'follow' }); })
        .then(function () { return probe('GET', { method: 'GET', redirect: 'follow', cache: 'no-store' }); })
        .then(function () { return probe('POST credentials:omit', { method: 'POST', body: body, redirect: 'follow', credentials: 'omit', cache: 'no-store' }); })
        .then(function () {
          alert(head + '\n\nΔοκιμή τώρα:\n' + res.join('\n') + '\n\nonline: ' + navigator.onLine + ' · SW: ' + (!!(navigator.serviceWorker && navigator.serviceWorker.controller)));
        });
  }
  window.kpDiag = showDiag;
  document.addEventListener('DOMContentLoaded', function () {
    badge(); if (queue().length) flush();
    if (/[?&]diag\b/.test(location.search)) showDiag();
    // 5 γρήγορα πατήματα στο «KiposPro» ή στην έκδοση πάνω δεξιά → διάγνωση (δουλεύει και από το εικονίδιο)
    var taps = 0, tapT = null;
    ['mob-title','sb-logo-t','kp-build-tag'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      el.addEventListener('click', function () {
        taps++; clearTimeout(tapT); tapT = setTimeout(function () { taps = 0; }, 1500);
        if (taps >= 5) { taps = 0; showDiag(); }
      });
    });
    var tag = document.getElementById('kp-build-tag');
    if (tag) {
      var upd = function () { var n = queue().length; tag.textContent = KP_VERSION + (n ? ' · ' + n + '⏳' : ''); };
      upd(); setInterval(upd, 3000);
    }
  });

  window.KP_SYNC = { flush: flush, queue: queue, snapshot: snapshot };

  /* ---------- service worker ---------- */
  if ('serviceWorker' in navigator) {
    // ?reset — σβήνει την αποθηκευμένη εφαρμογή (όχι τα δεδομένα) και φορτώνει από την αρχή
    if (/[?&]reset\b/.test(location.search)) {
      navigator.serviceWorker.getRegistrations().then(function (rs) {
        return Promise.all(rs.map(function (r) { return r.unregister(); }));
      }).then(function () {
        return window.caches ? caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }) : null;
      }).then(function () { location.replace(location.pathname); });
      return;
    }
    // Μόλις εγκατασταθεί νέα έκδοση, ξαναφορτώνει μία φορά για να την πάρει
    var hadCtrl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadCtrl) return;
      if (sessionStorage.getItem('kp_sw_reloaded')) return;
      sessionStorage.setItem('kp_sw_reloaded', '1');
      snapshot();
      location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
        try { reg.update(); } catch (e) {}
      }).catch(function () {});
    });
  }
})();
