/** How far through a tall scene the viewport is, 0..1. */
export function progress(top, height, viewport) {
  if (height <= viewport) return 1;
  return Math.min(Math.max(-top / (height - viewport), 0), 1);
}

/** How far a block has travelled across the screen, 0 as it enters to 1 as it leaves. */
export function passage(top, height, viewport) {
  return Math.min(Math.max((viewport - top) / (viewport + height), 0), 1);
}

/** Pinned scenes need permission to move and room to fit. */
export function motionAllowed({ width, height, reduce }) {
  return !reduce && width >= 768 && height >= 640;
}

function start() {
  const root = document.documentElement;
  const moving = document.querySelectorAll('[data-scene], [data-drift]');
  const count = document.querySelector('[data-count]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.querySelector('.hero');
  const intro = document.querySelector('.hero-copy');
  let queued = false;

  function update() {
    queued = false;
    const motion = motionAllowed({ width: innerWidth, height: innerHeight, reduce: reduce.matches });
    root.classList.toggle('motion', motion);
    // Where the hero copy ends, so the screenshot can start just under it on any screen.
    hero.style.setProperty('--copy', `${intro.offsetTop + intro.offsetHeight}px`);
    for (const block of moving) {
      // Without motion the property is removed, so CSS falls back to the finished state.
      if (!motion) block.style.removeProperty('--p');
      else {
        const box = block.getBoundingClientRect();
        const travelled = 'scene' in block.dataset ? progress : passage;
        block.style.setProperty('--p', travelled(box.top, box.height, innerHeight).toFixed(4));
      }
    }
    // Once the hero copy has all but faded, clicks must not reach the buttons you can no longer see.
    intro.style.pointerEvents = hero.style.getPropertyValue('--p') > 0.2 ? 'none' : '';
    const box = count.getBoundingClientRect();
    const share = motion ? Math.min(passage(box.top, box.height, innerHeight) * 2.4, 1) : 1;
    count.textContent = Math.round(share * count.dataset.count);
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

  // Tabbing back to the faded hero copy brings the hero back into view.
  intro.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible') && hero.style.getPropertyValue('--p') > 0.1) scrollTo(0, 0);
  });

  const seen = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('seen');
        seen.unobserve(entry.target);
      }
    }
  }, { threshold: 0.25 });
  document.querySelectorAll('[data-reveal]').forEach(element => seen.observe(element));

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

  for (const copy of document.querySelectorAll('[data-copy]')) {
    const commands = copy.closest('.install').querySelector('[data-commands]');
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
}

if (typeof document !== 'undefined') start();
