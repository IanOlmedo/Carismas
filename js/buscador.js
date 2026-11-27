/* =========================================================
   BUSCADOR — botón flotante (lupa) y panel lateral que no tapa la página.
   Busca en las fichas (nombre, nombre oficial, siglas, santos, datos y texto completo),
   las familias, el glosario y las páginas del sitio. Sin acentos ni mayúsculas, tolera
   un error de tipeo en los nombres. Atajos: "/" o Ctrl/Cmd + K para abrir, Esc para cerrar.
   ========================================================= */
(() => {
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/(\w)\.(?=\w)/g, '$1').replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const VACIAS = new Set('de del la las el los y e o u a en un una al con por para que se su sus lo le'.split(' '));
  const tokens = s => norm(s).split(' ').filter(w => w && !VACIAS.has(w));
  const plano = s => String(s).replace(/\$\{MK\.\w\}/g, '').replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const suave = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const ancho = () => matchMedia('(min-width: 900px)').matches;

  /* ---------- índice (se arma la primera vez que se abre) ---------- */
  let INDICE = null;
  const campo = (texto, peso, etiqueta, opts = {}) => {
    const t = plano(texto);
    return { texto: t, n: ' ' + norm(t) + ' ', palabras: [...new Set(tokens(t))], peso, etiqueta, ...opts };
  };
  function armarIndice() {
    const out = [];
    for (const [id, x] of Object.entries(FICHAS)) {
      const santos = x.secciones.flatMap(s => [...s.html.matchAll(/<div class="saint">\s*<b>([^<]+)<\/b>/g)].map(m => m[1]));
      const siglas = (x.datos.find(d => d[0] === 'Siglas') || [])[1] || '';
      out.push({
        tipo: 'ficha', id, fam: x.familia, titulo: x.nombre, sub: x.latin, href: '#' + id,
        campos: [
          campo(x.nombre, 100, null, { fuzzy: true }),
          campo(x.latin, 80, 'Nombre oficial', { fuzzy: true }),
          campo(siglas, 80, 'Siglas'),
          campo(santos.join(' · '), 45, 'Santos', { fuzzy: true, lista: santos, sec: 'santos' }),
          campo(x.tarjeta, 30, null),
          campo(x.lema[0], 22, 'Lema'),
          ...x.datos.filter(d => d[0] !== 'Siglas').map(([k, v]) => campo(v, 24, k)),
          campo(x.resumen, 16, null),
          ...x.secciones.map(s => campo(s.html, 6, s.titulo, { sec: s.id }))
        ]
      });
    }
    for (const f of FAMILIAS) out.push({
      tipo: 'familia', id: f.id, fam: f.id, titulo: f.nombre, sub: f.era, href: '#fam-' + f.id,
      campos: [campo(f.nombre, 70, null, { fuzzy: true }), campo(f.que, 12, null), campo(f.rasgos.join(' '), 8, null)]
    });
    for (const [k, [t, d]] of Object.entries(GLOSARIO)) out.push({
      tipo: 'termino', id: k, titulo: t, sub: d, href: '#glosario',
      campos: [campo(t, 60, null, { fuzzy: true }), campo(d, 8, null)]
    });
    const PAGINAS = [
      ['rezar', 'Rezar', 'Liturgia del día, Rosario paso a paso y oraciones', 'rezar oracion oraciones rosario misterios angelus regina caeli lecturas evangelio dia liturgia horas salve credo padre nuestro ave maria'],
      ['brujula', 'Brújula vocacional', '¿Con qué te identificás? Diez preguntas', 'brujula test cuestionario preguntas vocacion afinidad cual es mi camino'],
      ['discernir', 'Guía de discernimiento', 'Por dónde empezar y a quién acudir', 'discernir discernimiento acompañamiento espiritual director retiro vocacion empezar guia'],
      ['familias', 'Las ocho familias', 'Todas las formas de vida y sus fichas', 'familias indice todas fichas formas de vida'],
      ['glosario', 'Glosario', 'Palabras difíciles, explicadas', 'glosario palabras diccionario terminos significado'],
      ['sugerir', 'Sugerir o corregir', 'Proponer una ficha o avisar de un error', 'sugerir sugerencia corregir correccion error contacto mail']
    ];
    for (const [id, t, s, kw] of PAGINAS) out.push({
      tipo: 'pagina', id, titulo: t, sub: s, href: '#' + id,
      campos: [campo(t, 60, null, { fuzzy: true }), campo(kw, 30, null)]
    });
    return out;
  }

  /* ---------- coincidencias ---------- */
  function cerca(a, b) { // distancia de edición ≤ 1 (un error de tipeo)
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, dif = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++dif > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return dif + (a.length - i) + (b.length - j) <= 1;
  }
  function calidad(t, c) {
    let mejor = 0;
    for (const w of c.palabras) {
      if (w === t) return 1;
      if (w.startsWith(t)) mejor = Math.max(mejor, t.length >= 3 ? .8 : .5);
      else if (t.length >= 4 && w.includes(t)) mejor = Math.max(mejor, .35);
      else if (c.fuzzy && t.length >= 5 && w.length >= 4 && (cerca(t, w) || cerca(t, w.slice(0, t.length)))) mejor = Math.max(mejor, .55);
    }
    return mejor;
  }
  function puntuar(e, ts, frase) {
    let total = 0, hallados = 0, mejorCampo = null, mejorAporte = 0;
    for (const t of ts) {
      let mejor = 0, cual = null;
      for (const c of e.campos) { const q = calidad(t, c) * c.peso; if (q > mejor) { mejor = q; cual = c; } }
      if (mejor) { hallados++; total += mejor; if (mejor > mejorAporte) { mejorAporte = mejor; mejorCampo = cual; } }
    }
    if (!hallados) return null;
    if (hallados < ts.length) { if (ts.length < 3 || hallados / ts.length < .66) return null; total *= .5; }
    if (frase.includes(' ')) for (const c of e.campos) if (c.n.includes(' ' + frase + ' ') || c.n.includes(' ' + frase)) {
      total += c.peso * 1.5; if (c.peso * 1.5 >= mejorAporte) { mejorAporte = c.peso * 1.5; mejorCampo = c; } break;
    }
    return { e, total, campo: mejorCampo };
  }

  /* fragmento del texto alrededor de la coincidencia, con las palabras resaltadas */
  function fragmento(texto, ts, largo = 130) {
    const n = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    let pos = -1;
    for (const t of ts) { const p = n.search(new RegExp('(^|[^a-z0-9ñ])' + t.replace(/[^a-z0-9ñ]/g, ''))); if (p >= 0 && (pos < 0 || p < pos)) pos = p; }
    if (pos < 0) pos = 0;
    let ini = Math.max(0, pos - 40), fin = Math.min(texto.length, ini + largo);
    if (ini > 0) ini = texto.indexOf(' ', ini) + 1 || ini;
    return (ini > 0 ? '…' : '') + resaltar(texto.slice(ini, fin), ts) + (fin < texto.length ? '…' : '');
  }
  function resaltar(texto, ts) {
    const n = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const marcas = [];
    for (const t of ts) {
      if (t.length < 2) continue;
      const re = new RegExp('(^|[^a-z0-9ñ])(' + t + '[a-z0-9ñ]*)', 'g'); let m;
      // NFD de "ñ" ocupa dos posiciones: se compara sobre el texto ya sin tildes y con la misma longitud
      while ((m = re.exec(n))) marcas.push([m.index + m[1].length, m.index + m[0].length]);
    }
    if (!marcas.length || n.length !== texto.length) return esc(texto);
    marcas.sort((a, b) => a[0] - b[0]);
    let out = '', i = 0;
    for (const [a, b] of marcas) { if (a < i) continue; out += esc(texto.slice(i, a)) + '<mark>' + esc(texto.slice(a, b)) + '</mark>'; i = b; }
    return out + esc(texto.slice(i));
  }

  function buscar(q) {
    INDICE = INDICE || armarIndice();
    const ts = tokens(q), frase = ts.join(' ');
    if (!ts.length) return null;
    const r = INDICE.map(e => puntuar(e, ts, frase)).filter(Boolean).sort((a, b) => b.total - a.total);
    // cada grupo descarta lo que queda muy lejos de su mejor resultado
    const de = tipo => { const g = r.filter(x => x.e.tipo === tipo); return g.filter(x => x.total >= g[0].total * .12); };
    return { ts, grupos: [
      ['Fichas', de('ficha').slice(0, 8)],
      ['Familias', de('familia').slice(0, 3)],
      ['Páginas', de('pagina').slice(0, 2)],
      ['Glosario', de('termino').slice(0, 4)]
    ].filter(g => g[1].length) };
  }

  /* ---------- interfaz ---------- */
  const LUPA = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>`;
  const ICONO_TIPO = {
    ficha: `<svg viewBox="0 0 20 20"><path d="M5 2.5h7l3 3v12H5Z"/><path d="M8 9h4M8 12h4"/></svg>`,
    familia: `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="2.5"/><path d="M10 2.5v5M10 12.5v5M2.5 10h5M12.5 10h5"/></svg>`,
    pagina: `<svg viewBox="0 0 20 20"><path d="M4 10h11M11 6l4 4-4 4"/></svg>`,
    termino: `<svg viewBox="0 0 20 20"><path d="M4 3.5h9.5a2 2 0 0 1 2 2v11H6a2 2 0 0 1-2-2Z"/><path d="M4 14.5a2 2 0 0 1 2-2h9.5"/></svg>`
  };
  const SUGERENCIAS = ['Compañía de Jesús', 'Santa Teresita', 'Don Bosco', 'Madre Teresa', 'Mendoza', 'hospitales', 'misiones', 'matrimonio'];

  document.body.insertAdjacentHTML('beforeend', `
  <button type="button" id="busBtn" class="bus-fab" aria-label="Buscar en la enciclopedia" aria-controls="bus" aria-expanded="false" title="Buscar (/)">
    ${LUPA}<span class="bus-fab-t">Buscar</span>
  </button>
  <aside id="bus" class="bus" role="dialog" aria-modal="false" aria-labelledby="busT" inert>
    <div class="bus-head">
      <div class="bus-top"><p class="eyebrow" id="busT">Buscar en la enciclopedia</p>
        <button type="button" class="bus-x" id="busX" aria-label="Cerrar el buscador"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></div>
      <label class="bus-field">${LUPA}
        <input id="busQ" type="search" autocomplete="off" spellcheck="false" placeholder="Una orden, un santo, una palabra…"
          role="combobox" aria-controls="busR" aria-expanded="false" aria-autocomplete="list" aria-describedby="busAyuda">
        <button type="button" class="bus-clear" id="busC" aria-label="Borrar la búsqueda" hidden><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg></button>
      </label>
    </div>
    <div class="bus-body" id="busR" role="listbox" aria-label="Resultados"></div>
    <p class="bus-foot" id="busAyuda"><span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> cerrar</span></p>
    <p class="sr-only" id="busVivo" aria-live="polite"></p>
  </aside>`);

  const btn = $('#busBtn'), panel = $('#bus'), input = $('#busQ'), res = $('#busR'), vivo = $('#busVivo'), limpiar = $('#busC');
  let activo = -1, abierto = false;

  function inicioVacio() {
    res.innerHTML = `
      <div class="bus-sec"><p class="bus-g">Probá con</p>
        <div class="bus-chips">${SUGERENCIAS.map(s => `<button type="button" class="bus-chip" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>
      <div class="bus-sec"><p class="bus-g">O recorré una familia</p>
        <ul class="bus-list">${FAMILIAS.map((f, i) => `<li><a class="bus-it" role="option" id="bus-o${i}" href="#fam-${f.id}" data-fam="${f.id}">
          <span class="bus-dot" aria-hidden="true"></span><span class="bus-txt"><b>${esc(f.nombre)}</b><small>${f.fichas.length} fichas · ${esc(f.era)}</small></span></a></li>`).join('')}</ul></div>`;
    activo = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
  }

  function pintar() {
    const q = input.value;
    limpiar.hidden = !q;
    const r = buscar(q);
    if (!r) { inicioVacio(); vivo.textContent = ''; return; }
    let n = 0;
    const filas = r.grupos.map(([g, items]) => `
      <div class="bus-sec"><p class="bus-g">${g}</p><ul class="bus-list">${items.map(({ e, campo: c }) => {
        let detalle = '';
        if (e.tipo === 'ficha' && c && c.etiqueta === 'Nombre oficial') detalle = '';
        else if (e.tipo === 'ficha' && c && c.etiqueta) {
          if (c.lista) { const s = c.lista.filter(x => r.ts.some(t => norm(x).split(' ').some(w => w.startsWith(t) || (t.length >= 5 && cerca(t, w))))); detalle = `<span class="bus-por">${esc(c.etiqueta)}</span>${resaltar((s.length ? s : c.lista).slice(0, 2).join(' · '), r.ts)}`; }
          else if (c.peso >= 20) detalle = `<span class="bus-por">${esc(c.etiqueta)}</span>${resaltar(c.texto, r.ts)}`;
          else detalle = `<span class="bus-por">${esc(c.etiqueta)}</span>${fragmento(c.texto, r.ts)}`;
        } else if (e.tipo === 'ficha' && c && c.peso < 80) detalle = fragmento(c.texto, r.ts);
        else if (e.tipo === 'termino' || e.tipo === 'pagina' || e.tipo === 'familia') detalle = fragmento(e.sub, r.ts, 110);
        const sub = e.tipo === 'ficha' ? resaltar(e.sub, r.ts) : '';
        const sec = c && c.sec ? ` data-sec="${c.sec}"` : '';
        return `<li><a class="bus-it t-${e.tipo}" role="option" id="bus-o${n++}" href="${e.href}"${e.fam ? ` data-fam="${e.fam}"` : ''}${e.tipo === 'termino' ? ` data-term="${e.id}"` : ''}${sec}>
          ${e.fam ? '<span class="bus-dot" aria-hidden="true"></span>' : `<span class="bus-ic" aria-hidden="true">${ICONO_TIPO[e.tipo]}</span>`}
          <span class="bus-txt"><b>${resaltar(e.titulo, r.ts)}</b>${sub ? `<small class="bus-lat">${sub}</small>` : ''}${detalle ? `<small>${detalle}</small>` : ''}</span>
          <span class="bus-go" aria-hidden="true">${ICONO_TIPO.pagina}</span></a></li>`;
      }).join('')}</ul></div>`).join('');
    res.innerHTML = filas || `
      <div class="bus-nada"><p><b>No se encontraron coincidencias para «${esc(q.trim())}».</b></p>
        <p>Probá con otra palabra, el nombre de un santo o la sigla de la orden (por ejemplo, “SJ” u “OFM”). Si falta una comunidad, se puede <a href="#sugerir">sugerir</a>.</p></div>`;
    vivo.textContent = n ? `${n} resultado${n === 1 ? '' : 's'}` : 'Sin resultados';
    input.setAttribute('aria-expanded', String(n > 0));
    mover(n ? 0 : -1, false);
  }

  function opciones() { return [...res.querySelectorAll('.bus-it')]; }
  function mover(i, scroll = true) {
    const o = opciones();
    o.forEach(x => x.removeAttribute('aria-selected'));
    activo = o.length ? (i + o.length) % o.length : -1;
    if (activo < 0) { input.removeAttribute('aria-activedescendant'); return; }
    o[activo].setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', o[activo].id);
    if (scroll) o[activo].scrollIntoView({ block: 'nearest' });
  }

  function ir(a) {
    const href = a.getAttribute('href'), sec = a.dataset.sec, term = a.dataset.term;
    if (term) { // los términos se abren en la ventanita del glosario, sin salir de la página
      const [n, d] = GLOSARIO[term]; $('#tipT').textContent = n; $('#tipD').textContent = d; $('#tipL').dataset.k = term; $('#tip').hidden = false;
    } else {
      if (location.hash === href) route(); else location.hash = href.slice(1);
      if (sec) setTimeout(() => {
        const el = document.getElementById('s-' + sec);
        if (el) { el.scrollIntoView({ behavior: suave(), block: 'start' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
      }, 80);
    }
    opciones().forEach(x => x.classList.toggle('actual', x === a));
    if (!ancho()) cerrar(false);
  }

  function abrir() {
    if (abierto) { input.focus(); input.select(); return; }
    abierto = true;
    panel.inert = false; panel.classList.add('on'); btn.classList.add('off');
    btn.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('bus-abierto');
    if (!input.value) inicioVacio();
    setTimeout(() => input.focus({ preventScroll: true }), 60);
  }
  function cerrar(devolverFoco = true) {
    if (!abierto) return;
    abierto = false;
    panel.classList.remove('on'); btn.classList.remove('off');
    btn.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('bus-abierto');
    if (devolverFoco && panel.contains(document.activeElement)) btn.focus({ preventScroll: true });
    panel.inert = true;
  }

  btn.addEventListener('click', abrir);
  $('#busX').addEventListener('click', () => cerrar());
  limpiar.addEventListener('click', () => { input.value = ''; pintar(); input.focus(); });
  let espera;
  input.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(pintar, 90); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); mover(activo + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mover(activo - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(espera); if (input.value && !res.querySelector('[aria-selected]')) pintar(); const a = opciones()[activo]; if (a) ir(a); }
  });
  res.addEventListener('click', e => {
    const chip = e.target.closest('.bus-chip');
    if (chip) { input.value = chip.dataset.q; pintar(); input.focus(); return; }
    const a = e.target.closest('a.bus-it');
    if (a) { e.preventDefault(); ir(a); return; }
    if (e.target.closest('a[href^="#"]') && !ancho()) cerrar(false);
  });
  res.addEventListener('mousemove', e => { const a = e.target.closest('.bus-it'); if (a) { const i = opciones().indexOf(a); if (i !== activo) mover(i, false); } });

  document.addEventListener('keydown', e => {
    const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); abierto && document.activeElement === input ? cerrar() : abrir(); }
    else if (e.key === '/' && !escribiendo && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); abrir(); }
    else if (e.key === 'Escape' && abierto && $('#tip').hidden) { if (input.value && document.activeElement === input) { input.value = ''; pintar(); } else cerrar(); }
  });
  // En pantallas angostas, tocar la página (la franja que queda a la vista) cierra el panel.
  document.addEventListener('pointerdown', e => {
    if (abierto && !ancho() && !panel.contains(e.target) && !btn.contains(e.target) && !e.target.closest('#tip')) cerrar(false);
  });

  // Para la verificación automática.
  window.BUSCADOR = { buscar, abrir, cerrar };
})();
