// Applies saved display settings before first paint (no flash of the wrong theme).
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('b15:settings') || '{}');
    var r = document.documentElement;
    if (s.theme && s.theme !== 'auto') r.dataset.theme = s.theme === 'night' ? 'dark' : s.theme;
    if (s.theme === 'night') r.dataset.night = '1';
    if (s.spacing === 'wide') r.dataset.spacing = 'wide';
    if (s.links === 'under') r.dataset.links = 'under';
    if (s.targets === 'big') r.dataset.targets = 'big';
    if (s.font) r.dataset.font = s.font;
    if (s.size) r.dataset.size = s.size;
    if (s.contrast) r.dataset.contrast = s.contrast;
    if (s.motion) r.dataset.motion = s.motion;
  } catch (e) { /* storage blocked: defaults */ }
})();
