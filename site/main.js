/** How far through a tall scene the viewport is, 0..1. */
export function progress(top, height, viewport) {
  if (height <= viewport) return 1;
  return Math.min(Math.max(-top / (height - viewport), 0), 1);
}

/** Pinned scenes need permission to move and room to fit. */
export function motionAllowed({ width, height, reduce }) {
  return !reduce && width >= 768 && height >= 640;
}

function start() {
  const root = document.documentElement;
  const scenes = document.querySelectorAll('[data-scene]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let queued = false;

  function update() {
    queued = false;
    const motion = motionAllowed({ width: innerWidth, height: innerHeight, reduce: reduce.matches });
    root.classList.toggle('motion', motion);
    for (const scene of scenes) {
      // Without motion the property is removed, so CSS falls back to the finished state.
      if (!motion) scene.style.removeProperty('--p');
      else {
        const box = scene.getBoundingClientRect();
        scene.style.setProperty('--p', progress(box.top, box.height, innerHeight).toFixed(4));
      }
    }
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  }

  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  reduce.addEventListener('change', queue);
  update();

  const theme = document.querySelector('[data-theme-toggle]');
  const setTheme = light => {
    root.classList.toggle('light', light);
    theme.textContent = light ? 'Dark mode' : 'Light mode';
  };
  let stored = null;
  try { stored = localStorage.getItem('theme'); } catch { /* storage blocked: stay dark */ }
  setTheme(stored === 'light');
  theme.hidden = false;
  theme.addEventListener('click', () => {
    const light = !root.classList.contains('light');
    setTheme(light);
    try { localStorage.setItem('theme', light ? 'light' : 'dark'); } catch { /* not remembered */ }
  });

  const copy = document.querySelector('[data-copy]');
  const commands = document.querySelector('[data-commands]');
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(commands.textContent.trim());
      copy.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(commands);
      copy.textContent = 'Could not copy. Text selected.';
    }
    setTimeout(() => { copy.textContent = 'Copy commands'; }, 2500);
  });
}

if (typeof document !== 'undefined') start();
