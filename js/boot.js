// Applies saved display settings before first paint (no flash of the wrong theme).
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('b15:settings') || '{}');
    var r = document.documentElement;
    if (s.theme && s.theme !== 'auto') r.dataset.theme = s.theme;
    if (s.font) r.dataset.font = s.font;
    if (s.size) r.dataset.size = s.size;
    if (s.contrast) r.dataset.contrast = s.contrast;
    if (s.motion) r.dataset.motion = s.motion;
  } catch (e) { /* storage blocked: defaults */ }
})();
