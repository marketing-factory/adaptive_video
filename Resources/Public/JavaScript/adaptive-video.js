/**
 * Switches <video data-adaptive-video-src> elements to their HLS stream:
 * native HLS where available (Safari), otherwise hls.js, loaded only then.
 * The original stays as <source> and is used if the stream fails.
 */
const HLS_MODULE = new URL('./Contrib/hls.js/hls.light.min.mjs', import.meta.url).href;

let hlsPromise = null;
const loadHls = () => {
  hlsPromise ??= import(HLS_MODULE).then((module) => module.default);
  return hlsPromise;
};

/**
 * Applies what the renderer deferred, so the original was not loaded first.
 */
const applyDeferredAttributes = (video) => {
  const { adaptiveVideoPreload: preload, adaptiveVideoAutoplay: autoplay } = video.dataset;
  if (preload) {
    video.preload = preload;
  }
  if (autoplay) {
    video.autoplay = true;
    video.play().catch(() => {});
  }
};

const useOriginal = (video) => {
  video.removeAttribute('src');
  video.load();
  applyDeferredAttributes(video);
};

const useNativeHls = (video, source) => {
  video.addEventListener('error', () => useOriginal(video), { once: true });
  video.src = source;
  applyDeferredAttributes(video);
};

/**
 * Index of the lowest level whose resolution still covers the player box, i.e.
 * the quality the old <video mp4> would have loaded for this screen. hls.js
 * sorts levels from low to high, so the first match is the smallest sufficient
 * one. Falls back to the top level when the player has not been laid out yet
 * (size 0), so we never start low.
 */
const fittingLevel = (levels, video) => {
  const dpr = window.devicePixelRatio || 1;
  const width = (video.clientWidth || video.offsetWidth || 0) * dpr;
  const height = (video.clientHeight || video.offsetHeight || 0) * dpr;
  const top = levels.length - 1;
  if (!width || !height) {
    return top;
  }
  for (let i = 0; i < levels.length; i++) {
    if ((levels[i].width || 0) >= width && (levels[i].height || 0) >= height) {
      return i;
    }
  }
  return top;
};

const useHlsJs = (Hls, video, source) => {
  const { adaptiveVideoPreload: preload, adaptiveVideoAutoplay: autoplay, adaptiveVideoCapLevel: capLevel } = video.dataset;
  // Segments are only loaded right away if the video would load anyway
  const startNow = preload === 'auto' || Boolean(autoplay);
  const capToPlayerSize = capLevel === '1';
  // We trigger loading ourselves once the start level is set (see beginLoading),
  // so the first segment is already the quality fitting the screen instead of
  // hls.js' low conservative start level (a 240p bandwidth probe).
  const hls = new Hls({
    autoStartLoad: false,
    capLevelToPlayerSize: capToPlayerSize,
  });

  // Start at the best quality the screen can use and let ABR step down only if
  // the connection can't sustain it. This mirrors the old <video mp4>, which
  // always loaded the resolution fitting the screen, instead of hls.js playing
  // a low-resolution segment first and ramping up afterwards.
  const beginLoading = () => {
    const level = capToPlayerSize ? fittingLevel(hls.levels, video) : hls.levels.length - 1;
    // Seed the player-size cap with our own value: right after manifest parse
    // hls.js may still read a not-yet-laid-out 0×0 box and cap the start down to
    // the lowest rendition. Its own ResizeObserver corrects this afterwards.
    if (capToPlayerSize) {
      hls.autoLevelCapping = level;
    }
    hls.startLevel = level;
    hls.startLoad();
  };

  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    if (startNow) {
      beginLoading();
    }
  });
  if (!startNow) {
    // By the time the user presses play the element has been laid out.
    video.addEventListener('play', beginLoading, { once: true });
  }

  hls.on(Hls.Events.ERROR, (event, data) => {
    if (data.fatal) {
      hls.destroy();
      useOriginal(video);
    }
  });
  hls.loadSource(source);
  hls.attachMedia(video);
  applyDeferredAttributes(video);
};

const initialize = async (video) => {
  const source = video.dataset.adaptiveVideoSrc;
  const nativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== '';
  // Default on; only an explicit '0' from the renderer keeps the browser's
  // built-in HLS where it is offered.
  const preferHlsJs = video.dataset.adaptiveVideoPreferHlsjs !== '0';

  // Use the browser's built-in HLS when it is available and we are either not
  // asked to prefer hls.js, or hls.js cannot run anyway (no Media Source
  // Extensions, e.g. iOS Safari).
  if (nativeHls && (!preferHlsJs || !('MediaSource' in window || 'ManagedMediaSource' in window))) {
    useNativeHls(video, source);
    return;
  }

  // Prefer hls.js: unlike the browsers' built-in HLS (e.g. Chrome on macOS,
  // which reports it can play HLS but then starts on a low bandwidth-probe
  // segment) it lets us start at the quality that fits the screen. Fall back to
  // native HLS, then to the original <source>.
  try {
    const Hls = await loadHls();
    if (Hls.isSupported()) {
      useHlsJs(Hls, video, source);
      return;
    }
  } catch (error) {
    // hls.js could not be loaded; fall back below.
  }
  if (nativeHls) {
    useNativeHls(video, source);
    return;
  }
  useOriginal(video);
};

document.querySelectorAll('video[data-adaptive-video-src]').forEach(initialize);
