/* Every horse Minecraft can make, each doing the chosen action. */
(() => {
  const COATS = { white: 'White', creamy: 'Creamy', chestnut: 'Chestnut', brown: 'Brown', black: 'Black', gray: 'Gray', dark_brown: 'Dark brown' };
  const MARKS = { none: 'plain', white: 'stockings', whitefield: 'white patches', white_dots: 'white dots', black_dots: 'black dots' };
  const ACTIONS = { idle: 'Stand', walk: 'Walk', run: 'Gallop', eat: 'Eat', drink: 'Drink', love: 'Be petted', shake: 'Shake off a bath', bow: 'Play', hop: 'Jump', sit: 'Lie down', sleep: 'Sleep', call: 'Neigh', look: 'Look around', alert: 'Listen', dig: 'Paw the ground', thump: 'Stamp', groom: 'Groom' };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const select = document.getElementById('action');
  for (const [value, label] of Object.entries(ACTIONS)) select.append(new Option(label, value));

  const horses = [];
  for (const [coat, coatName] of Object.entries(COATS)) for (const [mark, markName] of Object.entries(MARKS)) {
    const figure = document.createElement('figure'), canvas = document.createElement('canvas'), caption = document.createElement('figcaption');
    caption.textContent = `${coatName}, ${markName}`;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${coatName} horse, ${markName}`);
    figure.append(canvas, caption);
    document.getElementById('horses').append(figure);
    horses.push({ canvas, seen: false, pet: { species: 'horse', variant: `${coat}:${mark}` } });
  }
  // Only the horses on screen are drawn.
  const watch = new IntersectionObserver(entries => { for (const e of entries) horses.find(h => h.canvas === e.target).seen = e.isIntersecting; dirty = true; });
  for (const h of horses) watch.observe(h.canvas);

  let dirty = true, last = 0;
  const redraw = () => { dirty = true; };
  select.addEventListener('change', redraw);
  addEventListener('resize', redraw);
  window.petDraw.onTexture(redraw);
  function frame(time) {
    requestAnimationFrame(frame);
    if (time - last < 50 || (calm.matches && !dirty)) return;
    last = time;
    dirty = false;
    for (const h of horses) if (h.seen) window.petDraw.portrait(h.canvas, h.pet, { name: select.value, t: calm.matches ? 0 : time / 1000 });
  }
  requestAnimationFrame(frame);
})();
