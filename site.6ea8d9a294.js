/* Bor Medical Center v3 — progressive enhancement. Every feature works without JS
   (links, anchors, native <details>); this script adds menus, dialogs and filters. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const normalize = (s) => String(s || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width: 1024px)');
  const plural = (n, [one, few, many]) => {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  };

  /* ---------- Search synonyms (content/search-synonyms.json) ---------- */
  let synonyms = {};
  let synonymsPromise = null;
  const loadSynonyms = () => {
    if (!synonymsPromise) {
      synonymsPromise = fetch('/search-synonyms.json')
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}))
        .then((j) => { synonyms = Object.fromEntries(Object.entries(j).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [normalize(k), v.map(normalize)])); return synonyms; });
    }
    return synonymsPromise;
  };
  /** The query plus every synonym expansion of the whole query or of any of its words. */
  const expandQuery = (q) => {
    const alts = new Set([q]);
    if (synonyms[q]) synonyms[q].forEach((v) => alts.add(v));
    for (const w of q.split(' ')) if (synonyms[w]) synonyms[w].forEach((v) => alts.add(q.replace(w, v).trim()));
    return [...alts].filter(Boolean);
  };

  /* ---------- Header: shrink on scroll ---------- */
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      root.classList.toggle('is-scrolled', window.scrollY > 40);
      ticking = false;
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Keep the fixed action outside the viewport while a contextual booking button is in view.
  const booking = $('main .primary[data-book], main form[data-form="booking"] button[type="submit"]');
  if (booking) {
    if (booking.href) for (const link of $$('.header-book, .action-bar [data-book], .m-menu [data-book]')) {
      link.href = booking.href;
      for (const key of ['bookDoctor', 'bookDoctorName', 'bookDirection']) {
        if (booking.dataset[key]) link.dataset[key] = booking.dataset[key];
      }
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        root.classList.toggle('has-local-booking', entry.isIntersecting);
      }, { rootMargin: '-64px 0px 0px' }).observe(booking);
    }
  }

  /* ---------- Mega menu ---------- */
  const megaToggle = $('[data-mega-toggle]');
  const mega = $('#mega-services');
  if (megaToggle && mega) {
    const item = megaToggle.closest('li');
    let openTimer, closeTimer;
    const setOpen = (open) => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      mega.hidden = !open;
      megaToggle.setAttribute('aria-expanded', String(open));
    };
    const isOpen = () => megaToggle.getAttribute('aria-expanded') === 'true';
    megaToggle.addEventListener('click', () => setOpen(!isOpen()));
    megaToggle.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true);
        $('a', mega)?.focus();
      }
    });
    const hoverCapable = window.matchMedia('(hover: hover) and (pointer: fine)');
    const enter = () => {
      if (!hoverCapable.matches) return;
      clearTimeout(closeTimer);
      if (!isOpen()) openTimer = setTimeout(() => setOpen(true), 150);
    };
    const leave = () => {
      if (!hoverCapable.matches) return;
      clearTimeout(openTimer);
      closeTimer = setTimeout(() => {
        if (!mega.contains(document.activeElement)) setOpen(false);
      }, 200);
    };
    for (const el of [item, mega]) {
      el.addEventListener('mouseenter', enter);
      el.addEventListener('mouseleave', leave);
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) {
        setOpen(false);
        megaToggle.focus();
      }
    });
    document.addEventListener('click', (e) => {
      if (isOpen() && !mega.contains(e.target) && !megaToggle.contains(e.target)) setOpen(false);
    });
    const header = megaToggle.closest('.site-header');
    header.addEventListener('focusout', (e) => {
      if (isOpen() && e.relatedTarget && !mega.contains(e.relatedTarget) && e.relatedTarget !== megaToggle) setOpen(false);
    });
  }

  /* ---------- Mobile menu ---------- */
  const menuButton = $('[data-menu]');
  const mMenu = $('#m-menu');
  const setMenu = (open) => {
    if (!menuButton || !mMenu) return;
    mMenu.hidden = !open;
    root.classList.toggle('menu-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    if (open) $('input, a, button, summary', mMenu)?.focus({ preventScroll: true });
  };
  menuButton?.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
  mMenu?.addEventListener('click', (e) => {
    if (e.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('menu-open')) {
      setMenu(false);
      menuButton.focus();
    }
  });
  desktop.addEventListener('change', () => desktop.matches && setMenu(false));

  /* ---------- Dialog helpers ---------- */
  const dialogReturn = new WeakMap();
  const openDialog = (dialog, opener) => {
    if (!dialog || dialog.open) return;
    dialogReturn.set(dialog, opener || document.activeElement);
    setMenu(false);
    dialog.showModal();
  };
  $$('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => dialogReturn.get(dialog)?.focus?.());
    $$('[data-close-dialog]', dialog).forEach((b) => b.addEventListener('click', () => dialog.close()));
  });

  /* ---------- Search dialog ---------- */
  const searchDialog = $('#search-dialog');
  $$('[data-search-open]').forEach((b) =>
    b.addEventListener('click', () => {
      openDialog(searchDialog, b);
      $('input', searchDialog)?.focus();
    }),
  );
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openDialog(searchDialog);
      $('input', searchDialog)?.focus();
    }
  });

  /* ---------- Accessibility panel (версия для слабовидящих) ---------- */
  const a11y = $('#a11y-panel');
  const applyA11y = () => {
    const size = store.get('a11y-text') || '1';
    root.classList.toggle('text-2', size === '2');
    root.classList.toggle('text-3', size === '3');
    root.classList.toggle('high-contrast', store.get('high-contrast') === 'true');
    root.classList.toggle('no-images', store.get('a11y-images') === 'off');
    if (a11y) {
      $$('[data-text-size]', a11y).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.textSize === size)));
      $('[data-contrast]', a11y)?.setAttribute('aria-pressed', String(root.classList.contains('high-contrast')));
      $('[data-images]', a11y)?.setAttribute('aria-pressed', String(root.classList.contains('no-images')));
    }
  };
  applyA11y();
  $$('[data-accessibility]').forEach((b) =>
    b.addEventListener('click', () => {
      a11y.hidden = !a11y.hidden;
      $$('[data-accessibility]').forEach((x) => x.setAttribute('aria-pressed', String(!a11y.hidden)));
      setMenu(false);
      if (!a11y.hidden) {
        window.scrollTo({ top: 0 });
        $('button', a11y)?.focus();
      }
    }),
  );
  // Settings persist across pages; while any is active the panel stays open so it can be reset.
  if (a11y && ((store.get('a11y-text') || '1') !== '1' || store.get('high-contrast') === 'true' || store.get('a11y-images') === 'off')) a11y.hidden = false;
  $$('[data-text-size]').forEach((b) => b.addEventListener('click', () => { store.set('a11y-text', b.dataset.textSize); applyA11y(); }));
  $('[data-contrast]')?.addEventListener('click', () => { store.set('high-contrast', String(!root.classList.contains('high-contrast'))); applyA11y(); });
  $('[data-images]')?.addEventListener('click', () => { store.set('a11y-images', root.classList.contains('no-images') ? 'on' : 'off'); applyA11y(); });
  $('[data-reset-accessibility]')?.addEventListener('click', () => {
    store.set('a11y-text', '1');
    store.set('high-contrast', 'false');
    store.set('a11y-images', 'on');
    applyA11y();
    a11y.hidden = true;
  });

  /* ---------- Section sidebars: sticky only when they fit the viewport ---------- */
  const sides = $$('.svc-side, .section-nav');
  const fitSides = () => sides.forEach((el) => {
    const room = window.innerHeight - 64 - 48;
    el.classList.toggle('is-sticky', desktop.matches && el.scrollHeight <= room);
  });
  if (sides.length) {
    fitSides();
    window.addEventListener('resize', fitSides, { passive: true });
    sides.forEach((el) => el.addEventListener('toggle', fitSides, true));
  }

  /* ---------- Details open on desktop only ---------- */
  const syncDesktopDetails = () => $$('[data-desktop-open]').forEach((d) => { d.open = desktop.matches; });
  syncDesktopDetails();
  desktop.addEventListener('change', syncDesktopDetails);

  /* Bring the current chip of a horizontal scroller into view. */
  $$('.svc-chips').forEach((row) => {
    const cur = $('.is-current, [aria-current]', row);
    if (cur && row.scrollWidth > row.clientWidth) row.scrollLeft = cur.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2;
  });

  /* ---------- Forms: booking, review, question, quality ---------- */
  // Every form first asks /api/booking/health. If nothing is configured the patient sees the
  // phone-first panel (and, for reviews/questions, the clinic-site form) — never a dead-end form.
  const bookingDialog = $('#booking-dialog');
  const pageBooking = $('main form[data-form="booking"]');
  let healthPromise = null;
  const health = () => {
    if (!healthPromise) {
      let cached = null;
      try { cached = sessionStorage.getItem('form-health'); } catch { /* storage unavailable */ }
      healthPromise = cached
        ? Promise.resolve(cached === 'true')
        : fetch('/api/booking/health', { headers: { Accept: 'application/json' } })
            .then((r) => (r.ok ? r.json() : { configured: false }))
            .then((j) => Boolean(j.configured))
            .catch(() => false)
            .then((ok) => {
              try { sessionStorage.setItem('form-health', String(ok)); } catch { /* ignore */ }
              return ok;
            });
    }
    return healthPromise;
  };
  const showPhoneFirst = (wrap, on) => {
    const form = $('form', wrap);
    $('[data-form-phone]', wrap).hidden = !on;
    form.hidden = on;
    const alt = wrap.parentElement?.querySelector('[data-form-alt]');
    if (alt) alt.hidden = on;
  };
  const applyHealth = (scope = document) => health().then((ok) => $$('[data-form-wrap]', scope).forEach((w) => showPhoneFirst(w, !ok)));
  if ($('[data-form-wrap]')) applyHealth();

  const track = (name, detail = {}) => window.dispatchEvent(new CustomEvent('bmc:analytics', { detail: { name, ...detail } }));

  const formatPhone = (value) => {
    let d = value.replace(/\D/g, '');
    if (d.startsWith('8')) d = '7' + d.slice(1);
    if (d && !d.startsWith('7')) d = '7' + d;
    d = d.slice(0, 11);
    const p = d.slice(1);
    let out = '+7';
    if (p.length) out += ' (' + p.slice(0, 3);
    if (p.length >= 3) out += ')';
    if (p.length > 3) out += ' ' + p.slice(3, 6);
    if (p.length > 6) out += '-' + p.slice(6, 8);
    if (p.length > 8) out += '-' + p.slice(8, 10);
    return out;
  };

  const routesMap = (() => {
    try { return JSON.parse(pageBooking?.dataset.routes || '{}'); } catch { return {}; }
  })();
  const prefill = (form, { doctorName, direction, from } = {}) => {
    if (from && routesMap[from]) {
      doctorName = doctorName || routesMap[from].doctor;
      direction = direction || routesMap[from].direction;
    }
    const ctx = $('[data-booking-context]', form);
    $('input[name=doctor]', form).value = doctorName || '';
    $('input[name=direction]', form).value = direction || '';
    $('input[name=page]', form).value = location.pathname;
    const label = doctorName ? 'Врач: ' + doctorName : direction ? 'Направление: ' + direction.replace(/:\s*/, ' — ') : '';
    if (ctx) {
      ctx.hidden = !label;
      ctx.textContent = label;
    }
  };
  const resetForm = (form) => {
    form.classList.remove('is-sent');
    $('[data-form-success]', form).hidden = true;
    $('.bform__status', form).textContent = '';
    $$('[aria-invalid=true]', form).forEach((x) => x.setAttribute('aria-invalid', 'false'));
    $$('.field__error', form).forEach((x) => { x.hidden = true; });
  };

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-book]');
    if (!trigger || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const ctx = { doctorName: trigger.dataset.bookDoctorName, direction: trigger.dataset.bookDirection };
    track('booking_open', { page: location.pathname, doctor: ctx.doctorName || '', direction: ctx.direction || '' });
    if (pageBooking) {
      e.preventDefault();
      prefill(pageBooking, ctx);
      pageBooking.closest('[data-form-wrap]').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
      $('input[name=name]', pageBooking)?.focus({ preventScroll: true });
      return;
    }
    if (!bookingDialog) return;
    e.preventDefault();
    const form = $('form', bookingDialog);
    form.reset();
    resetForm(form);
    prefill(form, ctx);
    openDialog(bookingDialog, trigger);
    applyHealth(bookingDialog).then(() => {
      const target = form.hidden ? $('[data-form-phone] a', bookingDialog) : $('input[name=name]', form);
      target?.focus();
    });
  });
  if (pageBooking) prefill(pageBooking, { from: new URLSearchParams(location.search).get('from') || '' });

  // Prefill the review form's doctor from ?doctor=slug (links from doctor pages).
  const qDoctor = new URLSearchParams(location.search).get('doctor');
  if (qDoctor) {
    $$('form[data-form="review"] select[name=doctor]').forEach((s) => {
      const o = $(`option[data-slug="${CSS.escape(qDoctor)}"]`, s);
      if (o) s.value = o.value;
    });
  }

  $$('form[data-form]').forEach((form) => {
    const type = form.dataset.form;
    const phone = $('[data-phone-mask]', form);
    phone?.addEventListener('focus', () => { if (!phone.value) phone.value = '+7 ('; });
    phone?.addEventListener('blur', () => { if (phone.value.replace(/\D/g, '').length <= 1) phone.value = ''; });
    phone?.addEventListener('input', () => {
      const atEnd = phone.selectionStart === phone.value.length;
      phone.value = formatPhone(phone.value);
      if (atEnd) phone.setSelectionRange(phone.value.length, phone.value.length);
    });
    const setError = (input, on) => {
      if (!input) return;
      input.setAttribute('aria-invalid', on ? 'true' : 'false');
      const err = $('#' + (input.getAttribute('aria-describedby') || '').split(' ')[0], form);
      if (err?.classList.contains('field__error')) err.hidden = !on;
    };
    const validate = () => {
      const bad = [];
      for (const el of $$('[required]', form)) {
        let ok = el.type === 'checkbox' ? el.checked : el.value.trim().length >= (el.tagName === 'TEXTAREA' ? 3 : 2);
        if (el.name === 'phone') ok = el.value.replace(/\D/g, '').length === 11;
        if (el.name === 'contact') ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()) || el.value.replace(/\D/g, '').length >= 10;
        setError(el, !ok);
        if (!ok) bad.push(el);
      }
      return bad;
    };
    // Re-validate while typing (not on blur), so error lines disappear before focus moves on and
    // the layout never shifts under the next click.
    $$('input, select, textarea', form).forEach((el) => ['input', 'change'].forEach((ev) => el.addEventListener(ev, () => { if (el.getAttribute('aria-invalid') === 'true') validate(); })));
    let sending = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (sending) return;
      const status = $('.bform__status', form);
      const bad = validate();
      if (bad.length) {
        status.textContent = 'Проверьте выделенные поля.';
        bad[0].focus();
        return;
      }
      const submit = $('button[type=submit]', form);
      const label = submit.textContent;
      sending = true;
      submit.disabled = true;
      submit.textContent = 'Отправляем…';
      status.textContent = 'Отправляем…';
      const pageInput = $('input[name=page]', form);
      if (pageInput && !pageInput.value) pageInput.value = location.pathname;
      try {
        const res = await fetch(form.getAttribute('action') || '/api/booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.ok) {
          form.classList.add('is-sent');
          const ok = $('[data-form-success]', form);
          ok.hidden = false;
          status.textContent = '';
          ok.setAttribute('tabindex', '-1');
          ok.focus();
          track(type === 'booking' ? 'booking_submit' : 'form_submit', { form: type, page: location.pathname });
        } else if (res.status === 400 && body.fields) {
          status.textContent = 'Проверьте выделенные поля.';
          body.fields.forEach((n) => setError($(`[name="${n}"]`, form), true));
        } else throw new Error(body.error || 'unavailable');
      } catch {
        // Delivery is not possible right now: switch to the phone-first panel, honestly.
        try { sessionStorage.setItem('form-health', 'false'); } catch { /* ignore */ }
        status.textContent = '';
        const wrap = form.closest('[data-form-wrap]');
        showPhoneFirst(wrap, true);
        const note = $('[data-form-phone] .phone-first__lead', wrap);
        if (note) note.textContent = 'Не удалось отправить онлайн — данные не отправлены. Позвоните, пожалуйста:';
        $('[data-form-phone] a', wrap)?.focus();
      } finally {
        sending = false;
        submit.disabled = false;
        submit.textContent = label;
      }
    });
  });

  // Analytics hooks: tel:, messenger and marked links dispatch events for an optional counter.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="tel:"], a[data-event]');
    if (!a || a.matches('[data-book]')) return;
    track(a.dataset.event || 'call_click', { href: a.getAttribute('href'), page: location.pathname });
  });

  /* ---------- «Все / Взрослым / Детям» switch (persisted) ---------- */
  const setAudience = (v) => {
    if (!['all', 'adult', 'kids'].includes(v)) v = 'all';
    root.dataset.audience = v;
    store.set('audience', v);
    $$('[data-aud-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.audSet === v)));
    window.dispatchEvent(new CustomEvent('bmc:audience', { detail: v }));
  };
  if ($('[data-aud-set]')) {
    setAudience(store.get('audience') || 'all');
    $$('[data-aud-set]').forEach((b) => b.addEventListener('click', () => setAudience(b.dataset.audSet)));
  }
  const audienceMatch = (el) => {
    const a = root.dataset.audience || 'all';
    return a === 'all' || el.dataset.aud === 'both' || el.dataset.aud === a;
  };

  /* ---------- Specialists filter ---------- */
  const docFilter = $('[data-doc-filter]');
  if (docFilter) {
    const PAGE = 12;
    const cards = $$('[data-doctor]');
    const groups = $$('[data-group]');
    const count = $('[data-doc-count]');
    const empty = $('[data-doc-empty]');
    const state = { q: '', dept: '', spec: '', top: false, kmn: false };
    const limits = new Map(groups.map((g) => [g, PAGE]));
    const render = () => {
      const q = normalize(state.q);
      const matches = (c) => {
        if (state.dept && c.dataset.dept !== state.dept) return false;
        if (!audienceMatch(c)) return false;
        if (state.spec && !(c.dataset.specialties || '').split('|').includes(state.spec)) return false;
        if (state.top && !c.dataset.top) return false;
        if (state.kmn && !c.dataset.kmn) return false;
        if (q && !expandQuery(q).some((alt) => normalize(c.dataset.name + ' ' + c.dataset.spec).includes(alt))) return false;
        return true;
      };
      let total = 0;
      groups.forEach((g) => {
        const matched = $$('[data-doctor]', g).filter(matches);
        const limit = limits.get(g);
        $$('[data-doctor]', g).forEach((c) => { c.hidden = true; });
        matched.slice(0, limit).forEach((c) => { c.hidden = false; });
        g.hidden = matched.length === 0;
        total += matched.length;
        const more = $('[data-doc-more]', g);
        more.hidden = matched.length <= limit;
        if (!more.hidden) more.textContent = `Показать ещё ${Math.min(PAGE, matched.length - limit)} из ${matched.length - limit}`;
      });
      count.textContent = total
        ? `Найдено: ${total} ${plural(total, ['специалист', 'специалиста', 'специалистов'])}`
        : 'Специалисты не найдены';
      empty.hidden = total > 0;
    };
    const update = (patch) => {
      Object.assign(state, patch);
      groups.forEach((g) => limits.set(g, PAGE));
      render();
    };
    loadSynonyms().then(() => render());
    window.addEventListener('bmc:audience', () => update({}));
    $('[name=q]', docFilter).addEventListener('input', (e) => update({ q: e.target.value }));
    $('[name=spec]', docFilter).addEventListener('change', (e) => update({ spec: e.target.value }));
    $('[name=top]', docFilter).addEventListener('change', (e) => update({ top: e.target.checked }));
    $('[name=kmn]', docFilter).addEventListener('change', (e) => update({ kmn: e.target.checked }));
    docFilter.addEventListener('submit', (e) => e.preventDefault());
    $$('[data-dept]', docFilter).forEach((b) =>
      b.addEventListener('click', () => {
        $$('[data-dept]', docFilter).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        update({ dept: b.dataset.dept });
      }),
    );
    groups.forEach((g) =>
      $('[data-doc-more]', g).addEventListener('click', () => {
        const before = $$('[data-doctor]', g).filter((c) => !c.hidden).length;
        limits.set(g, limits.get(g) + PAGE);
        render();
        $$('[data-doctor]', g).filter((c) => !c.hidden)[before]?.querySelector('.doc-card__name a')?.focus();
      }),
    );
    const params = new URLSearchParams(location.search);
    if (params.get('q')) $('[name=q]', docFilter).value = state.q = params.get('q');
    render();
  }

  /* ---------- Reviews: filter by doctor + show more ---------- */
  // Hidden reviews (filters, pagination) are measured when they enter the layout.
  const measureReview = (text) => {
    if (!text.clientWidth) return;
    const toggle = text.nextElementSibling;
    const limit = parseFloat(getComputedStyle(text).lineHeight) * 5;
    const long = text.scrollHeight > limit + 1;
    toggle.hidden = !long;
    text.classList.toggle('is-long', long);
    if (!long && toggle.getAttribute('aria-expanded') === 'true') toggle.click();
  };
  const reviewObserver = new ResizeObserver(entries => entries.forEach(e => measureReview(e.target)));
  $$('.review-card__text').forEach(text => {
    const toggle = text.nextElementSibling;
    toggle.addEventListener('click', () => {
      const open = text.classList.toggle('is-expanded');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Свернуть' : 'Читать полностью';
      if (!open && text.getBoundingClientRect().top < 64) text.scrollIntoView({block:'center'});
    });
    reviewObserver.observe(text);
  });
  document.fonts.ready.then(() => $$('.review-card__text').forEach(measureReview));

  const reviewsRoot = $('[data-reviews]');
  if (reviewsRoot) {
    const items = $$('[data-review]', reviewsRoot);
    const select = $('[data-reviews-doctor]', reviewsRoot);
    const more = $('[data-reviews-more]', reviewsRoot);
    const countEl = $('[data-reviews-count]', reviewsRoot);
    const PAGE = 10;
    let limit = PAGE;
    const render = () => {
      const slug = select?.value || '';
      const matched = items.filter((i) => !slug || i.dataset.doctor === slug);
      items.forEach((i) => { i.hidden = true; });
      matched.slice(0, more ? limit : matched.length).forEach((i) => { i.hidden = false; });
      if (more) more.hidden = matched.length <= limit;
      if (countEl) countEl.textContent = `${matched.length} ${plural(matched.length, ['отзыв', 'отзыва', 'отзывов'])}`;
    };
    select?.addEventListener('change', () => { limit = PAGE; render(); });
    more?.addEventListener('click', () => { limit += PAGE; render(); });
    render();
  }

  /* ---------- FAQ: search over the questions of this page ---------- */
  const faqInput = $('[data-faq-search]');
  if (faqInput) {
    const cards = $$('[data-faq-item]');
    const status = $('[data-faq-status]');
    faqInput.addEventListener('input', () => {
      const q = normalize(faqInput.value);
      let n = 0;
      cards.forEach((c) => {
        const hit = !q || normalize(c.textContent).includes(q);
        c.hidden = !hit;
        if (hit) n++;
        c.open = Boolean(q) && hit;
      });
      status.textContent = q ? `Найдено вопросов: ${n}` : '';
    });
  }

  /* ---------- Price list search ---------- */
  const priceInput = $('[data-price-search]');
  if (priceInput) {
    const rootEl = $('[data-price-root]');
    const groups = $$('[data-price-group]', rootEl);
    const sections = $$('[data-price-section]', rootEl);
    const statusEl = $('[data-price-status]', rootEl);
    const emptyEl = $('[data-price-empty]', rootEl);
    const jumps = $$('.price-index a[href^="#"], .price-chips a');
    let timer;
    const run = () => {
      const raw = priceInput.value.trim();
      const q = normalize(raw);
      let rows = 0;
      groups.forEach((g) => {
        const title = normalize($('h3', g).textContent);
        let groupRows = 0;
        $$('tbody tr', g).forEach((tr) => {
          const td = tr.firstElementChild;
          const text = td.textContent;
          const hit = !q || title.includes(q) || normalize(text).includes(q);
          tr.hidden = !hit;
          if (hit) groupRows++;
          if (q && normalize(text).includes(q)) {
            const idx = text.toLocaleLowerCase('ru').replace(/ё/g, 'е').indexOf(raw.toLocaleLowerCase('ru').replace(/ё/g, 'е'));
            td.innerHTML = idx >= 0 ? escapeHtml(text.slice(0, idx)) + '<mark>' + escapeHtml(text.slice(idx, idx + raw.length)) + '</mark>' + escapeHtml(text.slice(idx + raw.length)) : escapeHtml(text);
          } else if (td.innerHTML.includes('<mark>')) td.textContent = text;
        });
        g.hidden = !audienceMatch(g) || groupRows === 0;
        if (!g.hidden) rows += groupRows;
      });
      sections.forEach((s) => { s.hidden = !$$('[data-price-group]', s).some((g) => !g.hidden); });
      jumps.forEach(a => { (a.closest('li') || a).hidden = document.getElementById(a.hash.slice(1)).hidden; });
      statusEl.textContent = q ? (rows ? `Найдено позиций: ${rows}` : '') : '';
      emptyEl.hidden = !q || rows > 0;
    };
    priceInput.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    window.addEventListener('bmc:audience', run);
    if (root.dataset.audience !== 'all' || priceInput.value) run();
  }

  /* ---------- Scroll-spy for anchor tabs and price index ---------- */
  const spy = (links) => {
    const map = new Map(links.map((a) => [document.getElementById(decodeURIComponent(a.hash.slice(1))), a]).filter(([t]) => t));
    if (!map.size || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) {
          links.forEach((l) => l.classList.remove('is-active'));
          map.get(en.target)?.classList.add('is-active');
        }
      }
    }, { rootMargin: '-30% 0px -60% 0px' });
    map.forEach((a, t) => io.observe(t));
  };
  spy($$('.anchor-tabs a'));
  spy($$('.price-index a[href^="#"]'));

  const directions = $('[data-all-directions]');
  directions?.addEventListener('click', () => {
    const expanded = $('#direction-links').classList.toggle('is-expanded');
    directions.setAttribute('aria-expanded', String(expanded));
    directions.textContent = expanded ? 'Свернуть' : 'Показать все';
    if (expanded) $('#direction-links li:nth-child(13) a')?.focus();
    else directions.scrollIntoView({block:'center'});
  });

  /* ---------- Stats count-up ---------- */
  const counters = $$('[data-count]');
  if (counters.length && !reducedMotion.matches && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        io.unobserve(en.target);
        const el = en.target;
        const end = Number(el.dataset.count);
        const start = end > 1000 ? end - 26 : 0;
        const t0 = performance.now();
        const step = (t) => {
          const k = Math.min(1, (t - t0) / 1100);
          el.textContent = String(Math.round(start + (end - start) * (1 - Math.pow(1 - k, 3))));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }, { threshold: 0.6 });
    counters.forEach((c) => io.observe(c));
  }

  /* ---------- External widgets: shown only when they load ---------- */
  $$('[data-ext-widget]').forEach((box) => {
    const frame = $('iframe', box);
    const fallback = box.nextElementSibling;
    const done = setTimeout(() => { box.remove(); }, 8000);
    frame?.addEventListener('load', () => { clearTimeout(done); box.hidden = false; if (fallback) fallback.hidden = true; });
  });

  /* ---------- Lazy map ---------- */
  const maps = $$('[data-map]');
  if (maps.length) {
    const load = (el) => {
      if (el.querySelector('iframe')) return;
      const f = document.createElement('iframe');
      f.src = el.dataset.src;
      f.title = 'Карта: Bor Medical Center, г. Бор, ул. Мичурина, 15';
      f.loading = 'lazy';
      f.referrerPolicy = 'no-referrer-when-downgrade';
      el.appendChild(f);
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); load(en.target); } }), { rootMargin: '300px' });
      maps.forEach((m) => io.observe(m));
    } else maps.forEach(load);
  }

  /* ---------- Lightbox for certificate and gallery images ---------- */
  const lightboxRoots = $$('.prose');
  if (lightboxRoots.length) {
    const box = document.createElement('dialog');
    box.className = 'lightbox';
    box.setAttribute('aria-label', 'Просмотр изображения');
    box.innerHTML = '<div class="lightbox__bar"><span class="lightbox__count" aria-live="polite"></span><span><button type="button" class="icon-button" data-lb="prev" aria-label="Предыдущее">‹</button> <button type="button" class="icon-button" data-lb="next" aria-label="Следующее">›</button> <button type="button" class="icon-button" data-lb="close" aria-label="Закрыть">✕</button></span></div><figure><img alt=""></figure>';
    document.body.appendChild(box);
    const img = $('img', box);
    const counter = $('.lightbox__count', box);
    let list = [], index = 0, opener = null;
    const show = (i) => {
      index = (i + list.length) % list.length;
      const a = list[index];
      img.src = a.href;
      img.alt = $('img', a)?.alt || '';
      counter.textContent = `${index + 1} / ${list.length}`;
    };
    lightboxRoots.forEach((rootEl) =>
      rootEl.addEventListener('click', (e) => {
        const a = e.target.closest('a');
        if (!a || !a.querySelector('img') || !/\.(jpe?g|png|webp|gif)(\?|$)/i.test(a.getAttribute('href') || '')) return;
        e.preventDefault();
        list = $$('a', rootEl).filter((x) => x.querySelector('img') && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(x.getAttribute('href') || ''));
        opener = a;
        show(list.indexOf(a));
        box.showModal();
        $('[data-lb="close"]', box).focus();
      }),
    );
    box.addEventListener('click', (e) => {
      const action = e.target.closest('[data-lb]')?.dataset.lb;
      if (action === 'prev') show(index - 1);
      else if (action === 'next') show(index + 1);
      else if (action === 'close' || e.target === box) box.close();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') show(index - 1);
      if (e.key === 'ArrowRight') show(index + 1);
    });
    box.addEventListener('close', () => opener?.focus());
  }

  /* ---------- Site search page: grouped results with synonyms ---------- */
  const query = new URLSearchParams(location.search).get('q') || '';
  const searchResults = $('#search-results');
  const searchStatus = $('#search-status');
  if (searchResults) {
    const input = $('.search-page input[name=q]');
    if (input) input.value = query;
    const q = normalize(query);
    if (q) {
      searchStatus.textContent = 'Ищем по сайту…';
      Promise.all([
        fetch('/search-index.json').then((r) => { if (!r.ok) throw Error('Search unavailable'); return r.json(); }),
        loadSynonyms(),
      ])
        .then(([items]) => {
          const alts = expandQuery(q);
          const scored = items
            .map((item) => {
              const title = normalize(item.title);
              const hay = title + ' ' + normalize(item.text) + ' ' + normalize(item.meta);
              const hit = alts.some((alt) => alt.split(' ').every((t) => hay.includes(t)));
              if (!hit) return null;
              const inTitle = alts.some((alt) => title.includes(alt));
              const score = (title === q ? 100 : inTitle ? 60 : 10) + (item.type === 'doctor' ? 5 : item.type === 'service' ? 4 : 0);
              return { ...item, score };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score);
          const GROUPS = [['doctor', 'Врачи'], ['service', 'Услуги'], ['price', 'Цены'], ['article', 'Новости и статьи'], ['page', 'Другие страницы']];
          const LIMIT = { doctor: 12, service: 12, price: 15, article: 10, page: 15 };
          searchStatus.textContent = scored.length ? `Найдено: ${scored.length}` : 'Ничего не найдено. Проверьте название или попробуйте другой запрос.';
          searchResults.innerHTML = GROUPS.map(([type, label]) => {
            const list = scored.filter((x) => x.type === type).slice(0, LIMIT[type]);
            if (!list.length) return '';
            return `<section class="search-group"><h2>${label}</h2><ul>${list
              .map((x) => `<li><a class="search-hit" href="${escapeHtml(x.route)}">${
                type === 'doctor' ? (x.photo ? `<img class="search-hit__img" src="${escapeHtml(x.photo)}" alt="" loading="lazy">` : '<span></span>') : '<span></span>'
              }<span><span class="search-hit__title">${escapeHtml(x.title)}</span><span class="search-hit__text">${escapeHtml((x.text || '').slice(0, 220))}</span></span><span class="search-hit__meta">${escapeHtml(x.meta || '')}</span></a></li>`)
              .join('')}</ul></section>`;
          }).join('');
        })
        .catch(() => {
          searchStatus.innerHTML = 'Поиск временно недоступен. <button class="button secondary" type="button" id="retry-search">Попробовать ещё раз</button> или <a href="/sitemap/">открыть карту сайта</a>.';
          $('#retry-search').addEventListener('click', () => location.reload());
        });
    }
  }

  /* ---------- Analytics: Yandex Metrika only when a counter id is configured ---------- */
  const ymId = $('meta[name="ym-id"]')?.content;
  if (ymId && /^\d+$/.test(ymId)) {
    window.ym = window.ym || function ymQueue() { (window.ym.a = window.ym.a || []).push(arguments); };
    window.ym.l = Date.now();
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.appendChild(s);
    window.ym(Number(ymId), 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true });
    window.addEventListener('bmc:analytics', (e) => window.ym(Number(ymId), 'reachGoal', e.detail.name, e.detail));
  }

  /* ---------- Broken image → pale box (initials avatar for people) ---------- */
  const fallBack = (img) => {
    const box = img.closest('.media');
    if (!box || box.classList.contains('media--empty')) return;
    box.classList.add('media--empty');
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = box.dataset.fallback || '';
  };
  document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) fallBack(e.target); }, true);
  $$('.media img').forEach((img) => { if (img.complete && !img.naturalWidth) fallBack(img); });

  // Legacy hash routes of the old prototype remain addressable.
  if (location.pathname === '/' && /^#\/?(?:page|doctor|category|service)/.test(location.hash)) {
    const old = location.hash.slice(1).replace(/^\/?page\//, '');
    if (old.includes('__')) location.replace('/' + old.split('__').join('/') + '/');
  }
})();
