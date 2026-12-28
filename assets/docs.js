/* odAI Doku: Suche und Seitenleiste. Läuft nur im Browser, sendet und speichert nichts. */
(function () {
  "use strict";
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---- Seitenleiste: Unterkapitel auf- und zuklappen ---- */
  $$(".nv button").forEach(function (b) {
    b.addEventListener("click", function () {
      var open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", open);
      b.parentNode.nextElementSibling.hidden = !open;
    });
  });
  var toc = document.querySelector(".toc");
  if (toc) toc.addEventListener("click", function (e) {
    if (e.target.closest('.nv-sub a[href^="#"]')) toc.open = false;
  });

  /* Aktuelles Unterkapitel hervorheben */
  var bar = document.querySelector(".sidebar"), links = {}, heads = [];
  $$('.nv-sub a[href^="#"]').forEach(function (a) {
    var id = decodeURIComponent(a.getAttribute("href").slice(1)), h = document.getElementById(id);
    if (!h) return;
    if (!links[id]) { links[id] = []; heads.push(h); }
    links[id].push(a);
  });
  var active = null, tick = false;
  function spy() {
    tick = false;
    var id = null;
    for (var i = 0; i < heads.length; i++) if (heads[i].getBoundingClientRect().top < 120) id = heads[i].id;
    if (heads.length && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && window.scrollY > 0) id = heads[heads.length - 1].id;
    if (id === active) return;
    if (active) links[active].forEach(function (a) { a.removeAttribute("aria-current"); });
    active = id;
    if (!id) return;
    links[id].forEach(function (a) { a.setAttribute("aria-current", "true"); });
    var a = links[id].filter(function (x) { return bar && bar.contains(x); })[0];
    if (a && a.offsetParent) {
      var r = a.getBoundingClientRect(), s = bar.getBoundingClientRect();
      if (r.top < s.top + 20 || r.bottom > s.bottom - 20) bar.scrollTop += r.top - s.top - s.height / 2;
    }
  }
  if (heads.length) {
    addEventListener("scroll", function () { if (!tick) { tick = true; requestAnimationFrame(spy); } }, { passive: true });
    spy();
  }

  /* ---- Suche ---- */
  var dlg = document.querySelector(".ds");
  if (!dlg || !dlg.showModal) return;
  var input = dlg.querySelector("input"), list = dlg.querySelector(".ds-list"), msg = dlg.querySelector(".ds-msg"),
      clear = dlg.querySelector(".ds-clear"), ui = JSON.parse(dlg.dataset.ui), data = null, loading = false, sel = -1, MAX = 30;
  var mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  /* Zeichenweise vereinfachen, Länge bleibt gleich (für die Hervorhebung) */
  function fold(s) {
    return s.replace(/[^\x00-\x7f]/g, function (c) { return c === "ß" ? "s" : (c.normalize("NFD")[0] || c); }).toLowerCase();
  }
  /* Schreibweisen: „schluessel“ findet „Schlüssel“, „schliessen“ findet „schließen“ */
  function forms(w) {
    var f = fold(w), a = f.replace(/([aou])e/g, "$1"), b = f.length > 4 ? f.replace(/ss/g, "s") : f;
    return [f, a, b].filter(function (x, i, l) { return x && l.indexOf(x) === i; });
  }
  function load() {
    if (data || loading) return;
    loading = true;
    var s = document.createElement("script");
    s.src = dlg.dataset.index;
    s.onload = function () {
      var d = window.odaiSuche;
      data = d.e.map(function (e) {
        return { s: d.p[e[0]][0], page: d.p[e[0]][1], id: e[1], t: e[2], up: e[3], x: e[4],
                 ft: fold(e[2]), fp: fold(d.p[e[0]][1] + " " + e[3]), fx: fold(e[4]) };
      });
      run();
    };
    s.onerror = function () { loading = false; s.remove(); msg.textContent = ui.error; };
    document.head.appendChild(s);
  }
  function hit(hay, fs) {           /* 0 nichts, 1 mittendrin, 2 Wortanfang, 3 ganzes Wort */
    var best = 0;
    fs.forEach(function (f, n) {
      for (var i = hay.indexOf(f), c = 0; i >= 0 && c < 40; i = hay.indexOf(f, i + 1), c++) {
        var a = i === 0 || !/[a-z0-9]/.test(hay[i - 1]), z = !/[a-z0-9]/.test(hay[i + f.length] || " ");
        best = Math.max(best, (a ? (z ? 3 : 2) : 1) - (n ? 0.2 : 0));
        if (best === 3) return;
      }
    });
    return best;
  }
  function search(q) {
    var words = q.split(/[\s\-\/›,„“"”]+/).filter(Boolean).map(forms);
    if (!words.length) return null;
    var phrase = fold(q).trim(), res = [];
    data.forEach(function (e, n) {
      var score = 0, found = 0;
      words.forEach(function (fs) {
        var t = hit(e.ft, fs), p = hit(e.fp, fs), x = hit(e.fx, fs);
        if (t || p || x) found++;
        score += t * 12 + p * 3 + x * 2;
      });
      /* Seitenname allein reicht nicht, sonst träfe jeder Abschnitt der Seite */
      if (!found || !words.some(function (fs) { return hit(e.ft, fs) || hit(e.fx, fs); })) return;
      if (e.ft === phrase) score += 60; else if (e.ft.indexOf(phrase) === 0) score += 20;
      if (words.length > 1 && e.fx.indexOf(phrase) >= 0) score += 10;
      if (!e.id) score *= 1.25;
      if (e.s === "neu" || e.s === "index" || e.s === "beta") score *= 0.4;
      if (e.s === "mdm-einstellungen" && e.id && !(e.id.indexOf("key-") === 0 && e.ft === phrase)) score *= 0.4;
      res.push({ e: e, s: score, f: found, n: n });
    });
    var full = res.filter(function (r) { return r.f === words.length; }), some = false;
    if (!full.length && res.length) {
      var top = Math.max.apply(null, res.map(function (r) { return r.f; }));
      full = res.filter(function (r) { return r.f === top; }); some = true;
    }
    full.sort(function (a, b) { return b.s - a.s || a.n - b.n; });
    return { r: full, some: some, words: words };
  }
  function marked(el, s, words) {   /* nur Textknoten, kein HTML aus dem Index */
    var f = fold(s), spans = [];
    words.forEach(function (fs) {
      fs.some(function (w) {
        var i = f.indexOf(w), any = i >= 0;
        for (; i >= 0; i = f.indexOf(w, i + w.length)) if (w.length > 1) spans.push([i, i + w.length]);
        return any;
      });
    });
    spans.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var p = 0;
    spans.forEach(function (x) {
      if (x[0] < p) return;
      el.append(s.slice(p, x[0]));
      var m = document.createElement("mark"); m.textContent = s.slice(x[0], x[1]); el.append(m); p = x[1];
    });
    el.append(s.slice(p));
  }
  function snippet(e, words) {
    var at = -1;
    words.forEach(function (fs) { fs.forEach(function (w) { var i = e.fx.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }); });
    var a = Math.max(0, at - 50), z;
    if (a) { a = e.x.indexOf(" ", a) + 1; if (a > at) a = at; }
    z = Math.min(e.x.length, a + 150);
    if (z < e.x.length) z = Math.max(e.x.lastIndexOf(" ", z), Math.min(at + 20, e.x.length));
    return (a ? "… " : "") + e.x.slice(a, z) + (z < e.x.length ? " …" : "");
  }
  function pick(n, scroll) {
    var o = list.children;
    if (o[sel]) o[sel].setAttribute("aria-selected", "false");
    sel = o.length ? (n + o.length) % o.length : -1;
    if (sel < 0) { input.removeAttribute("aria-activedescendant"); return; }
    o[sel].setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", o[sel].id);
    if (scroll) o[sel].scrollIntoView({ block: "nearest" });
  }
  function run() {
    var q = input.value.trim();
    clear.hidden = !input.value;
    list.textContent = ""; msg.textContent = ""; sel = -1;
    var out = q && data ? search(q) : null;
    input.setAttribute("aria-expanded", !!(out && out.r.length));
    if (!out) { msg.textContent = q && !data ? ui.loading : ui.hint; pick(0); return; }
    if (!out.r.length) {
      var b = document.createElement("b"); b.textContent = ui.none.replace("{q}", function () { return q; });
      msg.append(b, ui.none2); pick(0); return;
    }
    msg.textContent = out.some ? ui.some : out.r.length === 1 ? ui.count1 : ui.count.replace("{n}", out.r.length);
    out.r.slice(0, MAX).forEach(function (r, i) {
      var e = r.e, a = document.createElement("a");
      a.href = e.s + ".html" + (e.id ? "#" + e.id : "");
      a.id = "ds-" + i; a.tabIndex = -1;
      a.setAttribute("role", "option"); a.setAttribute("aria-selected", "false");
      [["c", e.id ? e.page + (e.up ? " › " + e.up : "") : ""], ["t", e.t], ["s", snippet(e, out.words)]].forEach(function (x) {
        if (!x[1]) return;
        var el = document.createElement("span"); el.className = x[0];
        if (x[0] === "c") el.textContent = x[1]; else marked(el, x[1], out.words);
        a.append(el);
      });
      list.append(a);
    });
    list.scrollTop = 0;
    pick(0);
  }
  function open() {
    if (dlg.open) return;
    dlg.showModal(); load(); run(); input.focus(); input.select();
  }
  $$(".ds-open").forEach(function (b) {
    b.hidden = false;
    b.querySelector("kbd").textContent = mac ? "⌘K" : "Ctrl K";
    b.addEventListener("click", open);
  });
  document.addEventListener("keydown", function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); open(); }
    else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); open(); }
  });
  input.addEventListener("input", run);
  input.addEventListener("keydown", function (e) {
    if (e.isComposing) return;
    if (e.key === "ArrowDown") { e.preventDefault(); pick(sel + 1, true); }
    else if (e.key === "ArrowUp") { e.preventDefault(); pick(sel - 1, true); }
    else if (e.key === "Enter" && list.children[sel]) { e.preventDefault(); list.children[sel].click(); }
  });
  clear.addEventListener("click", function () { input.value = ""; run(); input.focus(); });
  dlg.querySelector(".ds-close").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest(".ds-list a")) dlg.close(); });
})();
