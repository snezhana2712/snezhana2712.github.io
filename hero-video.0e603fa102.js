(() => {
  const banner = document.querySelector('[data-banner]');
  if (!banner) return;
  const slides = [...banner.querySelectorAll('[data-slide]')];
  const dots = [...banner.querySelectorAll('[data-dot]')];
  const pause = banner.querySelector('[data-pause]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const constrained = () => motion.matches || navigator.connection?.saveData;
  let ready = false;
  let index = 0, visible = false, paused = false, manualPlay = false;
  let hovering = false, touching = false, timer, start;
  const videos = banner.querySelectorAll('video');
  const promos = slides.filter(s => s.dataset.slide === 'promo');
  const sync = () => {
    clearTimeout(timer);
    const current = slides[index];
    const video = current.querySelector('video');
    const stopped = paused || !!(constrained() && !manualPlay);
    const active = visible && !document.hidden && !stopped;
    pause.disabled = !video && (current.dataset.slide !== 'promo' || promos.length < 2 || constrained());
    const label = pause.disabled ? 'Автоматическая смена отключена' : (stopped ? 'Запустить ' : 'Приостановить ') + (video ? 'видео' : 'смену слайдов');
    pause.title = label;
    pause.setAttribute('aria-label', label);
    pause.dataset.stopped = String(!!stopped);
    for (const v of videos) if (v !== video || !active) v.pause();
    if (!active) return;
    if (video) {
      if (!ready && !manualPlay) return;
      if (!video.hasAttribute('src')) {
        video.muted = true;
        video.src = video.canPlayType('video/webm') ? video.dataset.webm : video.dataset.mp4;
      }
      video.play().catch(error => {
        if (error.name === 'AbortError' || current.hidden) return;
        paused = true;
        sync();
      });
    } else if (!pause.disabled && !hovering && !touching && !banner.contains(document.activeElement)) {
      timer = setTimeout(() => {
        const next = promos[(promos.indexOf(current) + 1) % promos.length];
        show(slides.indexOf(next), false);
      }, 7000);
    }
  };
  function show(n, announce = true) {
    index = (n + slides.length) % slides.length;
    manualPlay = false;
    slides.forEach((s,i) => {
      s.hidden = i !== index;
      dots[i]?.setAttribute('aria-pressed', String(i === index));
    });
    if (announce) banner.querySelector('[data-announcement]').textContent = dots[index]?.getAttribute('aria-label') || '';
    sync();
  }
  for (const video of videos) video.addEventListener('playing', () => video.classList.add('video-playing'));
  banner.querySelector('[data-prev]')?.addEventListener('click', () => show(index - 1));
  banner.querySelector('[data-next]')?.addEventListener('click', () => show(index + 1));
  dots.forEach((dot,i) => dot.addEventListener('click', () => show(i)));
  pause.addEventListener('click', () => {
    paused = pause.dataset.stopped !== 'true';
    manualPlay = !paused;
    sync();
  });
  banner.addEventListener('keydown', e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key) || !dots.length) return;
    e.preventDefault();
    show(index + (e.key === 'ArrowRight' ? 1 : -1));
    dots[index].focus({preventScroll:true});
  });
  banner.addEventListener('mouseenter', () => { hovering = true; sync(); });
  banner.addEventListener('mouseleave', () => { hovering = false; sync(); });
  banner.addEventListener('focusin', sync);
  banner.addEventListener('focusout', () => queueMicrotask(sync));
  banner.addEventListener('touchstart', e => { start = e.touches[0]; touching = true; sync(); }, {passive:true});
  banner.addEventListener('touchend', e => {
    touching = false;
    const end = e.changedTouches[0];
    const dx = end.clientX - start.clientX;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(end.clientY - start.clientY)) show(index + (dx < 0 ? 1 : -1));
    else sync();
  }, {passive:true});
  banner.addEventListener('touchcancel', () => { touching = false; sync(); });
  document.addEventListener('visibilitychange', sync);
  const preferenceChanged = () => { manualPlay = false; sync(); };
  motion.addEventListener('change', preferenceChanged);
  navigator.connection?.addEventListener('change', preferenceChanged);
  // Let the poster paint before requesting the teaser.
  const observe = () => {
    // Defer the multi-megabyte teaser until the light first view is settled.
    setTimeout(() => { ready = true; sync(); }, 1500);
    if (!('IntersectionObserver' in window)) { visible = true; sync(); return; }
    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.25;
      sync();
    }, {threshold: 0.25}).observe(banner.querySelector('.hero__media'));
  };
  sync();
  if (document.readyState === 'complete') observe();
  else window.addEventListener('load', observe, { once: true });
})();
