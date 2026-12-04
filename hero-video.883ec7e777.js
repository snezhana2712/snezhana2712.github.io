(() => {
  'use strict';

  const hero = document.querySelector('.hero');
  const video = hero?.querySelector('#hero-video');
  const toggle = hero?.querySelector('[data-video-toggle]');
  const label = toggle?.querySelector('[data-video-label]');

  if (!hero || !video || !toggle || !label) return;
  // The video only plays on desktop; phones and tablets keep the poster image
  // (the clip has a burned-in caption that collides with small layouts).
  if (window.matchMedia?.('(max-width: 1023px)').matches) return;

  const source = video.dataset.src;
  if (!source) return;

  const root = document.documentElement;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const slowConnections = new Set(['slow-2g', '2g', '3g']);

  let sourceAttached = video.hasAttribute('src');
  let isPlaying = false;
  let isInViewport = true;
  let explicitlyPaused = false;
  let deliberateOptIn = false;
  let retryNeeded = false;
  let playAttempt = 0;

  // Keep these properties in JavaScript as well as HTML. Some older mobile
  // browsers only honour inline muted autoplay when they are set as properties.
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');

  function hasConstrainedConnection() {
    return Boolean(connection?.saveData || slowConnections.has(connection?.effectiveType));
  }

  function highContrastActive() {
    if (root.classList.contains('high-contrast')) return true;

    // site.js restores this class from storage. Checking the same key prevents
    // a source request if this deferred script happens to execute first.
    try {
      return window.localStorage?.getItem('high-contrast') === 'true';
    } catch {
      return false;
    }
  }

  function automaticPlaybackSuppressed() {
    return Boolean(
      hero.dataset.autoplay === 'false' ||
      reducedMotion?.matches ||
      hasConstrainedConnection() ||
      highContrastActive()
    );
  }

  function pageIsAvailable() {
    return !document.hidden && isInViewport;
  }

  function setControl(text, accessibleName) {
    label.textContent = text;
    toggle.setAttribute('aria-label', accessibleName);
    toggle.hidden = false;
  }

  function syncControl() {
    if (isPlaying) {
      setControl('Пауза', 'Приостановить видео');
      return;
    }

    if (retryNeeded) {
      setControl('Повторить', 'Повторить воспроизведение видео');
      return;
    }

    if (automaticPlaybackSuppressed() && !deliberateOptIn) {
      setControl('Смотреть видео о центре', 'Смотреть видео о центре');
      return;
    }

    setControl('Воспроизвести', 'Воспроизвести видео');
  }

  function showPoster() {
    isPlaying = false;
    hero.classList.remove('video-playing');
    syncControl();
  }

  function pauseForRuntimeCondition() {
    playAttempt += 1;
    if (!video.paused) video.pause();
    showPoster();
  }

  function attachSource(forceReload = false) {
    if (sourceAttached && !forceReload) return;

    if (forceReload) {
      video.removeAttribute('src');
      video.load();
    }

    video.src = source;
    sourceAttached = true;
    video.load();
  }

  function requestPlayback({ explicit = false, forceReload = false } = {}) {
    if (!explicit && (explicitlyPaused || retryNeeded)) return;
    if (!pageIsAvailable()) return;
    if (!explicit && automaticPlaybackSuppressed() && !deliberateOptIn) return;

    attachSource(forceReload);
    syncControl();

    const attempt = ++playAttempt;
    let result;

    try {
      result = video.play();
    } catch {
      if (attempt !== playAttempt) return;
      retryNeeded = true;
      showPoster();
      return;
    }

    // The `playing` event, rather than a resolved promise, owns the visual
    // running state. The promise only tells us when an explicit retry is needed.
    if (result && typeof result.catch === 'function') {
      result.catch(() => {
        if (attempt !== playAttempt || !pageIsAvailable()) return;
        retryNeeded = true;
        showPoster();
      });
    }
  }

  function reconsiderAutomaticPlayback() {
    if (!pageIsAvailable()) {
      pauseForRuntimeCondition();
      return;
    }

    if (automaticPlaybackSuppressed() && !deliberateOptIn) {
      pauseForRuntimeCondition();
      return;
    }

    if (!explicitlyPaused && !retryNeeded && !isPlaying) requestPlayback();
  }

  video.addEventListener('playing', () => {
    if (!pageIsAvailable() || (automaticPlaybackSuppressed() && !deliberateOptIn)) {
      pauseForRuntimeCondition();
      return;
    }

    isPlaying = true;
    retryNeeded = false;
    hero.classList.add('video-playing');
    syncControl();
  });

  video.addEventListener('pause', showPoster);
  video.addEventListener('ended', showPoster);
  video.addEventListener('error', () => {
    retryNeeded = true;
    showPoster();
  });

  toggle.addEventListener('click', () => {
    if (isPlaying && !video.paused) {
      explicitlyPaused = true;
      playAttempt += 1;
      video.pause();
      return;
    }

    explicitlyPaused = false;
    deliberateOptIn = true;
    const forceReload = retryNeeded;
    retryNeeded = false;
    requestPlayback({ explicit: true, forceReload });
  });

  document.addEventListener('visibilitychange', reconsiderAutomaticPlayback);

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      isInViewport = Boolean(entry?.isIntersecting);
      reconsiderAutomaticPlayback();
    }, { threshold: 0.01 });
    observer.observe(hero);
  }

  const preferenceChanged = () => reconsiderAutomaticPlayback();
  if (typeof reducedMotion?.addEventListener === 'function') {
    reducedMotion.addEventListener('change', preferenceChanged);
  } else if (typeof reducedMotion?.addListener === 'function') {
    reducedMotion.addListener(preferenceChanged);
  }
  connection?.addEventListener?.('change', preferenceChanged);

  if ('MutationObserver' in window) {
    new MutationObserver(preferenceChanged).observe(root, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  if (automaticPlaybackSuppressed()) {
    syncControl();
  } else {
    attachSource();
    requestPlayback();
  }
})();
