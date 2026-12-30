document.documentElement.classList.add('js');

/* ---------- Header: background appears once the page is scrolled ---------- */
const nav = document.querySelector('.nav');
const updateNav = () => nav.classList.toggle('scrolled', scrollY > 10);
addEventListener('scroll', updateNav, { passive: true });
updateNav();

/* ---------- Hero flavours ---------- */
const hero = document.querySelector('.hero');
const slides = [...hero.querySelectorAll('.slide')];
const buttons = [...hero.querySelectorAll('[data-pick]')];
let leaveTimer;

// 3D bottles (bottle3d.js). Without 3D support, or with animations turned off, they stay still
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function model(holder, flavour, options) {
  const bottle = window.Bottle3D?.(holder, flavour, options);
  if (bottle && calm.matches) bottle.enter = () => bottle.ready.then(bottle.still);
  return bottle;
}
const models = slides.map(slide => model(slide.querySelector('.bottle'), slide.dataset.slide, {
  story: zoom => slide.style.setProperty('--zoom', zoom) // the fruit drifts outwards as the camera closes in
}));

// Start the entrance only once the first bottle and its fruit can be drawn
const start = () => {
  if (hero.classList.contains('go')) return;
  hero.classList.add('go');
  models[slides.findIndex(s => s.classList.contains('active'))]?.enter(100);
};
const firstImages = [...slides[0].querySelectorAll('.art img')];
Promise.allSettled([...firstImages.map(img => img.decode()), models[0]?.ready]).then(start);
setTimeout(start, 2500);

function show(flavour) {
  const next = slides.find(s => s.dataset.slide === flavour);
  const current = slides.find(s => s.classList.contains('active'));
  if (!next || next === current) return;

  clearTimeout(leaveTimer);
  slides.forEach(s => s.classList.remove('leaving'));
  current.classList.remove('active');
  current.classList.add('leaving');
  current.inert = true;
  current.setAttribute('aria-hidden', 'true');

  next.style.setProperty('--wait', '.4s'); // let the old bottle drop out first
  next.classList.add('active');
  next.inert = false;
  next.removeAttribute('aria-hidden');

  pieces[slides.indexOf(next)].forEach(p => {
    Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0 });
    p.img.style.translate = p.img.style.rotate = '';
  });
  models.forEach((m, i) => { if (slides[i] !== current && slides[i] !== next) m?.stop(); });
  models[slides.indexOf(next)]?.enter(400);
  hero.dataset.flavour = flavour;
  buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.pick === flavour));
  leaveTimer = setTimeout(() => {
    current.classList.remove('leaving');
    models[slides.indexOf(current)]?.stop();
  }, 600);
}
buttons.forEach(b => b.addEventListener('click', () => show(b.dataset.pick)));

/* ---------- Fruit in water: pieces drift away from the cursor, get carried by its
   movement, then sway back to their place. Distances are in hero units (--u). ---------- */
const WATER = { reach: 30, ripple: 90, push: 190, wake: 0.9, spring: 13, drag: 2.3 };
const pieces = slides.map(slide => [...slide.querySelectorAll('.bit')].map(el => ({
  el, img: el.firstElementChild, x: 0, y: 0, vx: 0, vy: 0,
  weight: el.matches('.far, .still') ? 0.55 : 1 // background and grouped pieces move less
})));
const cursor = { x: 0, y: 0, vx: 0, vy: 0, time: 0, inside: false };
let swimming = false, lastFrame = 0;

function swim(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.033);
  lastFrame = now;
  const list = pieces[slides.findIndex(s => s.classList.contains('active'))];
  const unit = list[0].el.parentElement.offsetHeight / 78;
  const fade = Math.exp(-7 * dt);
  cursor.vx *= fade; cursor.vy *= fade;
  let moving = cursor.inside;

  const boxes = list.map(p => p.el.getBoundingClientRect());
  list.forEach((p, i) => {
    let ax = -WATER.spring * p.x - WATER.drag * p.vx;
    let ay = -WATER.spring * p.y - WATER.drag * p.vy;
    if (cursor.inside) {
      const dx = (boxes[i].left + boxes[i].width / 2 - cursor.x) / unit + p.x;
      const dy = (boxes[i].top + boxes[i].height / 2 - cursor.y) / unit + p.y;
      const distance = Math.hypot(dx, dy) || 0.01;
      const near = Math.max(0, 1 - distance / WATER.reach);
      const stir = Math.max(0, 1 - distance / WATER.ripple); // the ripple travels further
      const push = WATER.push * near * near * p.weight;
      ax += dx / distance * push + cursor.vx * WATER.wake * stir * stir * p.weight;
      ay += dy / distance * push + cursor.vy * WATER.wake * stir * stir * p.weight;
    }
    p.vx += ax * dt; p.vy += ay * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.vx) + Math.abs(p.vy) > 0.05) moving = true;
    p.img.style.translate = `${(p.x * unit).toFixed(2)}px ${(p.y * unit).toFixed(2)}px`;
    p.img.style.rotate = `${(p.x * 2.4 + p.vx * 0.8).toFixed(2)}deg`;
  });
  swimming = moving;
  if (moving) requestAnimationFrame(swim);
}
hero.addEventListener('pointermove', e => {
  if (calm.matches) return;
  const unit = innerWidth / 144, dt = (e.timeStamp - cursor.time) / 1000;
  if (cursor.inside && dt > 0 && dt < 0.2) {
    const limit = v => Math.max(-140, Math.min(140, v));
    cursor.vx = limit(cursor.vx * 0.6 + (e.clientX - cursor.x) / unit / dt * 0.4);
    cursor.vy = limit(cursor.vy * 0.6 + (e.clientY - cursor.y) / unit / dt * 0.4);
  }
  Object.assign(cursor, { x: e.clientX, y: e.clientY, time: e.timeStamp, inside: true });
  if (!swimming) { swimming = true; lastFrame = performance.now(); requestAnimationFrame(swim); }
});
const leaveWater = () => { cursor.inside = false; };
hero.addEventListener('pointerleave', leaveWater);
hero.addEventListener('pointercancel', leaveWater);

/* ---------- Moving strips: copy the list once for a seamless loop ---------- */
document.querySelectorAll('.track').forEach(track => {
  const copy = track.firstElementChild.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  track.append(copy);
});

/* ---------- About: plays when reached, and replay on every visit ---------- */
function scene(section, wait) {
  const bottles = [...section.querySelectorAll('[data-model]')].map(el => model(el, el.dataset.model, { lean: +el.dataset.lean || 0 }));
  new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio >= 0.35 && !section.classList.contains('in')) {
      section.classList.add('in');
      bottles.forEach(b => b?.enter(wait));
    } else if (!entry.isIntersecting) {
      section.classList.remove('in');
      bottles.forEach(b => b?.stop());
    }
  }, { threshold: [0, 0.35] }).observe(section);
}
scene(document.querySelector('.about'), 100);

/* ---------- Sip More: scrolling moves it, forwards and backwards ---------- */
{
  const sip = document.querySelector('.sip'), bottle = model(sip.querySelector('.sip-bottle'), 'watermelon');
  let place = null, frame = 0, last = 0, seen = false;
  const goal = () => { const r = sip.getBoundingClientRect(); return Math.max(-1, Math.min(1, (innerHeight / 2 - r.top - r.height / 2) / ((innerHeight + r.height) / 2))); };
  const show = () => { sip.style.setProperty('--go', place.toFixed(4)); bottle?.turn(place * -2.9); }; // the label faces front mid-screen
  function follow(now) {
    frame = 0;
    const to = goal(), dt = Math.min((now - last) / 1000, .05); last = now;
    place = place === null || Math.abs(to - place) < .0004 ? to : place + (to - place) * (1 - Math.exp(-dt * 9)); // trails the scroll softly
    show();
    if (seen && place !== to) frame = requestAnimationFrame(follow);
  }
  const wake = () => { if (seen && !frame) { last = performance.now(); frame = requestAnimationFrame(follow); } };
  if (!calm.matches) {
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (!seen) place = null; wake(); }, { rootMargin: '60px' }).observe(sip);
    addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake);
  }
}

// The splash behind "Sip more" plays only while it is on screen
const splash = document.querySelector('.sip-splash');
new IntersectionObserver(([entry]) => {
  if (calm.matches) return; // the still picture stays
  if (entry.isIntersecting) splash.play().catch(() => {}); else splash.pause();
}, { threshold: .15 }).observe(splash);

/* ---------- Meet Glowryt: cap, water, press and shake ---------- */
{
  const how = document.querySelector('.how'), steps = [...how.querySelectorAll('li')], STARTS = [0, 3, 5.6];
  const light = n => steps.forEach((s, i) => { s.classList.toggle('on', i === n); s.classList.toggle('done', i < n); s.firstElementChild.setAttribute('aria-current', i === n ? 'step' : 'false'); });
  const bottle = model(how.querySelector('.how-bottle'), 'lime', { guide: light });
  if (bottle && !calm.matches) {
    how.classList.add('live'); light(0);
    steps.forEach((s, i) => s.firstElementChild.addEventListener('click', () => { light(i); bottle.enter(0, STARTS[i]); }));
    new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= .5 && !how.classList.contains('in')) { how.classList.add('in'); bottle.enter(300); }
      else if (!entry.isIntersecting) { how.classList.remove('in'); bottle.stop(); }
    }, { threshold: [0, .5] }).observe(how);
  }
}

/* ---------- Ready banner: the layers shift a little with the cursor ---------- */
const ready = document.querySelector('.ready');
ready.addEventListener('pointermove', e => {
  if (calm.matches || e.pointerType !== 'mouse') return;
  const box = ready.getBoundingClientRect();
  ready.style.setProperty('--mx', ((e.clientX - box.left) / box.width - .5).toFixed(3));
  ready.style.setProperty('--my', ((e.clientY - box.top) / box.height - .5).toFixed(3));
});
ready.addEventListener('pointerleave', () => { ready.style.setProperty('--mx', 0); ready.style.setProperty('--my', 0); });

/* ---------- Panels: phone menu, cart and search (the last two are filled in by shop.js) ---------- */
const drawer = document.querySelector('.drawer');
function openPanel(panel) {
  if (!panel.open) panel.showModal();
  document.documentElement.classList.add('menu-lock');
  requestAnimationFrame(() => panel.classList.add('open'));
}
function closePanel(panel) {
  panel.classList.remove('open');
  document.documentElement.classList.remove('menu-lock');
  setTimeout(() => { if (!panel.classList.contains('open')) panel.close(); }, calm.matches ? 0 : 380);
}
const closeMenu = () => closePanel(drawer);
document.querySelector('.menu-open').addEventListener('click', () => openPanel(drawer));
document.querySelectorAll('dialog').forEach(panel => {
  panel.addEventListener('click', e => { if (e.target === panel || e.target.closest('a, .menu-close')) closePanel(panel); });
  panel.addEventListener('cancel', e => { e.preventDefault(); closePanel(panel); });
});
matchMedia('(min-width:901px)').addEventListener('change', e => { if (e.matches && drawer.open) closeMenu(); });

/* ---------- Customer videos play silently while they are on screen ---------- */
const videos = document.querySelectorAll('.ugc video');
if (videos.length && !calm.matches) {
  const watch = new IntersectionObserver(list => list.forEach(({ target, isIntersecting }) => {
    if (isIntersecting) target.play().catch(() => {}); else target.pause();
  }), { threshold: 0.4 });
  videos.forEach(video => watch.observe(video));
}

/* ---------- Sections ease in once as they are reached ---------- */
if (!calm.matches) {
  const shown = new IntersectionObserver(entries => entries.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    shown.unobserve(target);
    target.classList.add('shown');
    setTimeout(() => target.classList.remove('reveal', 'shown'), 1900); // hand back to the hover styles
  }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.head>*, .card, .meet-left>*, .meet-right>*, .about-copy>*, .why>*, .ugc-card, .steps article, .faq-left>*, .faq details, .ready .wrap>*, .ready-trio button, .how, .foot-in>*, .meet-panel, .love-line, .reviews').forEach(el => {
    el.style.setProperty('--late', Math.min([...el.parentElement.children].indexOf(el), 5) * 0.09 + 's');
    el.classList.add('reveal');
    shown.observe(el);
  });
}

/* ---------- Footer: a water surface with fizz bubbles rising to it ---------- */
(() => {
  const tide = document.querySelector('.tide canvas'), fizz = document.querySelector('.fizz');
  const top = tide.getContext('2d'), water = fizz.getContext('2d');
  let width = 0, deep = 0, high = 0, unit = 1, bubbles = [], pops = [], seen = false, frame = 0, last = 0;

  const fresh = anywhere => {
    const size = (Math.random() ** 2.6 * 7.5 + 1.3) * unit; // mostly tiny, a few larger
    return { x: Math.random() * width, y: anywhere ? Math.random() * deep : deep + size, size,
      speed: (26 + size / unit * 9 + Math.random() * 16) * unit, sway: Math.random() * 6.28, reach: (.4 + Math.random()) * 5 * unit, glow: .28 + Math.random() * .4 };
  };
  function fit() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    width = fizz.offsetWidth; deep = fizz.offsetHeight; high = tide.offsetHeight;
    unit = Math.max(.8, Math.min(width / 1440, 1.5));
    for (const [canvas, pen, h] of [[tide, top, high], [fizz, water, deep]]) {
      canvas.width = width * ratio; canvas.height = h * ratio; pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    bubbles = Array.from({ length: Math.round(Math.min(150, 45 + width / 14)) }, () => fresh(true));
    pops = [];
  }
  const surface = (x, t, layer) => high * (.60 - layer * .13)
    + Math.sin(x / (210 * unit) + t * (.7 + layer * .2) + layer * 2) * high * .10
    + Math.sin(x / (93 * unit) - t * (1.1 - layer * .15) + layer) * high * .045;

  function paint(t, dt) {
    top.clearRect(0, 0, width, high);
    [['rgba(150,215,150,.22)', 2], ['rgba(70,145,90,.45)', 1], ['#26633d', 0]].forEach(([color, layer]) => {
      top.beginPath(); top.moveTo(0, high + 1);
      for (let x = 0; x <= width + 8; x += 8) top.lineTo(x, surface(x, t, layer));
      top.lineTo(width + 8, high + 1); top.closePath(); top.fillStyle = color; top.fill();
    });
    top.beginPath(); // light catching the water line
    for (let x = 0; x <= width + 8; x += 8) top.lineTo(x, surface(x, t, 0));
    top.strokeStyle = 'rgba(225,255,225,.38)'; top.lineWidth = 1.4 * unit; top.stroke();

    water.clearRect(0, 0, width, deep);
    bubbles.forEach((b, i) => {
      b.y -= b.speed * dt; b.sway += dt * 1.8;
      const x = b.x + Math.sin(b.sway) * b.reach, line = surface(x, t, 0) - high; // height of the water line above the footer
      if (b.y < line + b.size) { if (b.size > 2.2 * unit) pops.push({ x, y: high + line, size: b.size, age: 0 }); bubbles[i] = fresh(false); return; }
      const ball = (pen, y) => {
      pen.globalAlpha = b.glow;
      pen.beginPath(); pen.arc(x, y, b.size, 0, 6.29); pen.fillStyle = 'rgba(190,240,195,.16)'; pen.fill();
      pen.strokeStyle = '#e4ffe6'; pen.lineWidth = Math.max(.7, b.size * .13); pen.stroke();
      pen.beginPath(); pen.arc(x - b.size * .34, y - b.size * .36, b.size * .2, 0, 6.29); pen.fillStyle = '#fff'; pen.fill();
      pen.globalAlpha = 1;
      };
      if (b.y > -b.size) ball(water, b.y);
      if (b.y < b.size) ball(top, b.y + high);
    });
    pops = pops.filter(p => (p.age += dt * 2.4) < 1);
    pops.forEach(p => { // each larger bubble throws up a few specks as it bursts
      top.fillStyle = `rgba(235,255,235,${(.75 * (1 - p.age)).toFixed(2)})`;
      for (let k = -1; k <= 1; k++) {
        top.beginPath(); top.arc(p.x + k * p.size * 2.2 * p.age, p.y - p.size * (4.2 - Math.abs(k)) * (p.age - p.age * p.age) * 1.6, 1.1 * unit, 0, 6.29); top.fill();
      }
    });
  }
  function run(now) {
    frame = 0;
    if (!seen) return;
    paint(now / 1000, Math.min((now - last) / 1000, .05)); last = now;
    if (!calm.matches) frame = requestAnimationFrame(run);
  }
  const wake = () => { if (seen && !frame) { last = performance.now(); frame = requestAnimationFrame(run); } };
  new ResizeObserver(() => { fit(); wake(); }).observe(fizz);
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; wake(); }, { rootMargin: '120px' }).observe(fizz);
})();

/* ---------- Smooth scroll: the page glides after the wheel, and links glide to their section ----------
   Touch, keyboard and scrollbar keep the browser's own scrolling. Off when animations are turned off. */
(() => {
  const page = document.documentElement;
  const limit = y => Math.max(0, Math.min(y, page.scrollHeight - innerHeight));
  const go = y => scrollTo({ top: y, behavior: 'instant' });
  let place = 0, target = 0, frame = 0, last = 0, glide = null;
  const stop = () => { cancelAnimationFrame(frame); frame = 0; glide = null; };

  function step(now) {
    const dt = Math.min((now - last) / 1000, .05); last = now;
    const nudge = scrollY - place; // the layout shifted or the scrollbar was used: carry on from there
    if (Math.abs(nudge) > 3) { place += nudge; target = limit(target + nudge); if (glide) glide.from += nudge; }
    if (glide) { // to a link's section, following it if the layout shifts
      const t = Math.min((now - glide.began) / glide.time, 1), e = t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
      place = glide.from + (limit(glide.where()) - glide.from) * e;
      if (t === 1) { go(place); return stop(); }
    } else {
      place += (target - place) * (1 - Math.exp(-dt * 8));
      if (Math.abs(target - place) < .4) { go(target); return stop(); }
    }
    go(place);
    frame = requestAnimationFrame(step);
  }
  const begin = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };

  addEventListener('wheel', e => {
    if (calm.matches || document.querySelector('dialog[open]') || e.ctrlKey || e.shiftKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    glide = null;
    if (!frame) place = target = scrollY;
    else if (Math.abs(target - place) > innerHeight * 2) target = place;
    target = limit(target + e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1));
    begin();
  }, { passive: false });
  for (const type of ['keydown', 'pointerdown', 'touchstart']) addEventListener(type, stop, { passive: true, capture: true }); // first, so a key that opens a link doesn't cancel its own glide

  document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    const section = link && link.hash.length > 1 && document.getElementById(link.hash.slice(1));
    if (!section || calm.matches || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    stop();
    history.pushState(null, '', link.hash);
    const where = () => section.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(section).scrollMarginTop) || 0);
    place = scrollY;
    glide = { from: place, where, began: performance.now(), time: Math.min(1700, 750 + Math.abs(where() - place) * .16) };
    section.tabIndex = -1; section.style.outline = 'none';
    section.focus({ preventScroll: true }); // keyboard users continue from the section they jumped to
    begin();
  });
})();
