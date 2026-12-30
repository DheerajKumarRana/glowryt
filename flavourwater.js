/* ---------- Flavour powder falling into water ----------
   Background of the "A little glow" section. Powder of one flavour is poured in from above, dissolves
   in curling plumes and changes the colour of the water; then the next flavour does the same.
   The water is a small fluid simulation on the graphics card, the powder a few thousand separate grains.
   Needs <canvas class="flavour-water"> inside the section. Without WebGL 2, or with animations turned
   off, the canvas is removed and the soft gradient in styles.css stays. */
(() => {
  const canvas = document.querySelector('.flavour-water');
  if (!canvas) return;
  const section = canvas.parentElement, copy = section.querySelector('.about-copy');
  const POWDER = [[.89, .80, .10], [.93, .27, .22], [.45, .62, .12]]; // the dry powder, same order
  const TASTES = [[.90, .93, .36], [.985, .47, .36], [.60, .78, .20]]; // lime, watermelon, matcha
  const CYCLE = 8;      // seconds each flavour gets
  const SURFACE = .5;   // water line: 0 is the top of the section, 1 the bottom
  const POUR = 3.0;     // seconds the powder is poured for
  const gl = !matchMedia('(prefers-reduced-motion: reduce)').matches && canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { canvas.remove(); return; }

  const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D;
  in vec2 uv; out vec4 o; uniform vec2 cell; uniform float ratio, dt, time;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  `;
  const PASSES = {
    // carry a field along with the water
    carry: `uniform sampler2D field, flow; uniform float fade;
      void main() { vec2 v = texture(flow, uv).xy; vec4 c = texture(field, uv - dt * v / vec2(ratio, 1.)); o = vec4(c.rgb * exp(-fade * dt), c.a); }`,
    // flavour is heavier than water, so it sinks; small eddies curl its edges
    force: `uniform sampler2D flow, dye, curl;
      void main() { vec2 v = texture(flow, uv).xy; vec3 d = texture(dye, uv).rgb; float heavy = min(d.r + d.g + d.b, 2.5);
        float l = abs(texture(curl, uv - vec2(cell.x, 0)).x), r = abs(texture(curl, uv + vec2(cell.x, 0)).x), b = abs(texture(curl, uv - vec2(0, cell.y)).x), t = abs(texture(curl, uv + vec2(0, cell.y)).x), c = texture(curl, uv).x;
        vec2 n = vec2(t - b, l - r); n /= length(n) + 1e-4; v += dt * n * c * .16;
        v.y -= dt * heavy * .30;
        vec2 p = vec2(uv.x * ratio, uv.y) * 9.;
        v += dt * heavy * (.75 * (vec2(noise(p + time * .5), noise(p + 40. - time * .4)) - .5) + .8 * (vec2(noise(p * 3.1 + time), noise(p * 3.1 + 70. - time)) - .5));
        o = vec4(clamp(v, -2., 2.), 0, 1); }`,
    curl: `uniform sampler2D flow; void main() { o = vec4(texture(flow, uv + vec2(cell.x, 0)).y - texture(flow, uv - vec2(cell.x, 0)).y - texture(flow, uv + vec2(0, cell.y)).x + texture(flow, uv - vec2(0, cell.y)).x, 0, 0, 1) * .5 / cell.y * .02; }`,
    spread: `uniform sampler2D flow; void main() { float l = texture(flow, uv - vec2(cell.x, 0)).x, r = texture(flow, uv + vec2(cell.x, 0)).x, b = texture(flow, uv - vec2(0, cell.y)).y, t = texture(flow, uv + vec2(0, cell.y)).y; vec2 c = texture(flow, uv).xy;
        if (uv.x < cell.x) l = -c.x; if (uv.x > 1. - cell.x) r = -c.x; if (uv.y < cell.y) b = -c.y; if (uv.y > 1. - cell.y) t = -c.y; o = vec4(.5 * (r - l + t - b), 0, 0, 1); }`,
    press: `uniform sampler2D force, field; void main() { o = vec4((texture(field, uv - vec2(cell.x, 0)).x + texture(field, uv + vec2(cell.x, 0)).x + texture(field, uv - vec2(0, cell.y)).x + texture(field, uv + vec2(0, cell.y)).x - texture(force, uv).x) * .25, 0, 0, 1); }`,
    settle: `uniform sampler2D field, flow; void main() { vec2 v = texture(flow, uv).xy - .5 * vec2(texture(field, uv + vec2(cell.x, 0)).x - texture(field, uv - vec2(cell.x, 0)).x, texture(field, uv + vec2(0, cell.y)).x - texture(field, uv - vec2(0, cell.y)).x); o = vec4(v, 0, 1); }`,
    add: `uniform sampler2D field; uniform vec2 at; uniform vec4 amount; uniform float size;
      void main() { vec2 d = uv - at; d.x *= ratio; o = texture(field, uv) + amount * exp(-dot(d, d) / (size * size)); }`,
    // alpha of the dye: how far the water here has taken on the new flavour. It starts where the powder lands,
    // seeps outwards from there and is carried along by the currents
    mingle: `uniform sampler2D field; uniform float reset, late;
      void main() { vec4 c = texture(field, uv); vec2 d = vec2(.029 / ratio, .029); float a = min(c.a, 1.);
        float near = (texture(field, uv + vec2(d.x, 0)).a + texture(field, uv - vec2(d.x, 0)).a + texture(field, uv + vec2(0, d.y)).a + texture(field, uv - vec2(0, d.y)).a) * .25;
        vec2 p = vec2(uv.x * ratio, uv.y); float eager = .3 + 1.4 * noise(p * 4.3 + vec2(p.y, -p.x) * 2. + time * .25);
        a += .22 * (min(near, 1.) - a) + dt * 1.5 * eager * a * (1. - a) + dt * late * (1. - a);
        if (uv.y > 1. - ${SURFACE} + .02) a = 0.;                           // only the water, not the air above it
        o = vec4(c.rgb, reset > .5 ? 0. : clamp(a, 0., 1.)); }`,
    // powder meeting the water: an uneven line of flavour, never a round drop
    pour: `uniform sampler2D field; uniform vec4 pours[4], amount;
      void main() { float x = uv.x * ratio, sum = 0.;
        for (int i = 0; i < 4; i++) { float d = (x - pours[i].x) / pours[i].z; sum += pours[i].y * exp(-d * d); }
        float grain = noise(vec2(x * 46., time * 5.)) * .6 + noise(vec2(x * 120., time * 9.)) * .4; grain = smoothstep(.42, .82, grain);
        float deep = (1. - uv.y - ${SURFACE} - .014) / .013; o = texture(field, uv) + amount * sum * grain * exp(-deep * deep); }`,
    show: `uniform sampler2D dye; uniform vec3 tint, was; uniform vec4 pours[4], calm;
      void main() {
        float y = 1. - uv.y, x = uv.x * ratio, line = ${SURFACE} + .0045 * sin(x * 7. + time * 1.1) + .003 * sin(x * 15. - time * 1.7);
        for (int i = 0; i < 4; i++) { float d = (x - pours[i].x) / (pours[i].z * 2.4); line += pours[i].w * exp(-d * d) * (.004 + .011 * (noise(vec2(x * 38., time * 7.)) - .5) + .006 * sin(abs(x - pours[i].x) * 70. - time * 13.)); } // the pour ruffles the surface
        float px = 1.5 * cell.y, wet = smoothstep(line - px, line + px, y);
        vec4 here = texture(dye, uv); vec3 ink = here.rgb;                                    // how much light the flavour stops
        float depth = (y - line) / (1. - line);
        vec2 q = (uv - calm.xy) / calm.zw; float quiet = 1. - .50 * exp(-dot(q, q) * dot(q, q)); // calmer behind the text
        vec3 stop = (mix(was, tint, smoothstep(0., 1., here.a)) * (.75 + .45 * depth) + ink / (1. + .22 * ink) * quiet);
        float shaft = noise(vec2(x * 3.2 + y * 1.1 + time * .06, time * .10)) * noise(vec2(x * 7. + y * 1.6 - time * .05, 3.));
        stop *= 1.06 - .34 * shaft * (1. - depth);                          // light falling through the water
        stop += vec3(.020, .006, .008) * (1. - depth);
        vec3 c = exp(-stop);
        c = mix(c, c * .93, .6 * exp(-pow((y - line) / .0035, 2.))); c += .30 * (1. - c) * exp(-pow((y - line - .007) / .004, 2.));
        c = mix(vec3(1.), c, smoothstep(1., .90, y));                       // melts into the white below
        c = mix(vec3(1.), c, wet);
        o = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.); }`
  };
  const build = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
  const vertex = build(gl.VERTEX_SHADER, `#version 300 es
  in vec2 p; out vec2 uv; void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0, 1); }`);
  const programs = {};
  for (const [name, body] of Object.entries(PASSES)) {
    const p = gl.createProgram(), f = build(gl.FRAGMENT_SHADER, HEAD + body);
    gl.attachShader(p, vertex); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('Flavour water unavailable:', name, gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)); canvas.remove(); return; }
    const at = {}, count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); at[n] = gl.getUniformLocation(p, n); }
    programs[name] = { p, at };
  }
  // the powder itself: one point per grain
  const GRAINS = innerWidth > 900 ? 26000 : 10000, dust = new Float32Array(GRAINS * 4), grains = [];
  const powder = gl.createProgram();
  for (const shader of [build(gl.VERTEX_SHADER, `#version 300 es
    in vec4 g; uniform float ratio, tall, haze; out float shade, solid, soft;
    void main() { gl_Position = vec4(g.x / ratio * 2. - 1., 1. - g.y * 2., 0, 1); float s = g.z * tall; if (haze > 0.) { s = fract(g.z * 7717.) > .86 ? tall * .055 : 0.; solid = s > 0. ? haze * g.w : 0.; if (s == 0.) gl_Position = vec4(9.); } else solid = min(s, 1.) * g.w; gl_PointSize = max(s, 1.); soft = haze > 0. ? 1. : 0.; shade = fract(g.z * 9173.); }`),
  build(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in float shade, solid, soft; out vec4 o; uniform vec3 colour;
    void main() { vec2 d = gl_PointCoord - .5; float r = length(d), a = mix(smoothstep(.5, .30, r), pow(max(0., 1. - 2. * r), 2.), soft); vec3 c = colour * mix(.78, 1.12, shade) + .10 * (.5 - d.y - .35); o = vec4(c, 1.) * a * solid; }`)]) gl.attachShader(powder, shader);
  gl.bindAttribLocation(powder, 0, 'g'); gl.linkProgram(powder);
  if (!gl.getProgramParameter(powder, gl.LINK_STATUS)) { console.warn('Flavour powder unavailable:', gl.getProgramInfoLog(powder)); canvas.remove(); return; }
  const dustShape = gl.createVertexArray(), dustData = gl.createBuffer();
  gl.bindVertexArray(dustShape); gl.bindBuffer(gl.ARRAY_BUFFER, dustData); gl.bufferData(gl.ARRAY_BUFFER, dust.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function sheet(w, h) { // a picture the simulation can draw into
    const texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { texture, frame, w, h, free() { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); } };
  }
  let ratio = 1, sheets = null, clock = 0, tint = [0, 0, 0], was = tint, pours = [], round = -1, frame = 0, last = 0, seen = false, lost = false, veil = [.5, .5, .3, .2], stirred = null, words = [];

  function run(name, target, values) {
    const { p, at } = programs[name]; gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null);
    const w = target ? target.w : canvas.width, h = target ? target.h : canvas.height;
    gl.viewport(0, 0, w, h); gl.uniform2f(at.cell, 1 / w, 1 / h); gl.uniform1f(at.ratio, ratio); gl.uniform1f(at.dt, 1 / 60); gl.uniform1f(at.time, clock);
    let unit = 0;
    for (const [key, v] of Object.entries(values)) {
      if (at[key] === undefined) continue;
      if (v.texture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.texture); gl.uniform1i(at[key], unit++); }
      else if (typeof v === 'number') gl.uniform1f(at[key], v);
      else if (key === 'pours') gl.uniform4fv(at[key], v);
      else gl[v.length === 2 ? 'uniform2fv' : v.length === 3 ? 'uniform3fv' : 'uniform4fv'](at[key], v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const into = (name, pair, values) => { run(name, sheets[pair][1], values); sheets[pair].reverse(); };

  function fit() {
    const w = section.clientWidth, h = section.clientHeight;
    if (!w || !h || lost) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    const box = section.getBoundingClientRect(), text = copy.getBoundingClientRect();
    veil = [(text.left + text.width / 2 - box.left) / w, 1 - (text.top + text.height / 2 - box.top) / h, Math.min(.62, text.width / w * .60), text.height / h * .75];
    words = [['h2', .3], ['p', .72]].map(([tag, fade]) => { const r = copy.querySelector(tag).getBoundingClientRect(); return [(r.top - box.top) / h, (r.bottom - box.top) / h, fade]; });
    if (sheets && Math.abs(ratio - w / h) < .02) return;
    if (sheets) Object.values(sheets).flat().forEach(s => s.free());
    ratio = w / h;
    // about the same amount of detail whether the section is wide (desktop) or tall (phone)
    const size = cells => { const k = Math.sqrt(cells / ratio); return [Math.round(k * ratio), Math.round(k)]; };
    const flow = size(30000), dye = size(innerWidth > 900 ? 420000 : 200000), two = d => [sheet(...d), sheet(...d)];
    sheets = { flow: two(flow), press: two(flow), dye: two(dye), curl: [sheet(...flow)], force: [sheet(...flow)] };
  }
  const stops = c => c.map(v => -Math.log(v));

  function step() {
    const dt = 1 / 60; clock += dt;
    const turn = Math.floor(clock / CYCLE), t = clock % CYCLE, taste = stops(TASTES[turn % 3]);
    if (turn !== round) { // one generous stream, always down the middle
      round = turn; was = tint; tint = taste.map(v => v * .30);
      into('mingle', 'dye', { field: sheets.dye[0], reset: 1, late: 0 });
      pours = [{ x: .5 * ratio, start: .05, wide: ratio > 1 ? .21 : .10, wet: 0, sway: Math.random() * 6 }];
    }
    const s = sheets;
    for (const p of pours) {
      const pouring = t > p.start && t < p.start + POUR, ease = pouring ? Math.sin(Math.PI * (t - p.start) / POUR) ** .5 : 0;
      p.at = p.x + p.wide * .06 * Math.sin(clock * 1.7 + p.sway);
      for (let n = ease * GRAINS / (POUR * pours.length) * 1.05 * dt + Math.random(); n >= 1 && grains.length < GRAINS; n--) {
        const off = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5, fine = Math.random() ** 2.2;
        grains.push({ pour: p, taste: turn % 3, x: p.at + off * p.wide * .5, y: -.02 - Math.random() * .03, vx: off * .045 + (Math.random() - .5) * .02, vy: .34 + Math.random() * .16, size: .0014 + fine * .0036, wet: 0, life: .5 + Math.random() * 1.1, sway: Math.random() * 6 });
      }
      p.wet += ((p.hits || 0) - p.wet) * Math.min(1, dt * 7); p.hits = 0;
    }
    const share = GRAINS / (POUR * pours.length) * dt;
    for (let i = grains.length - 1; i >= 0; i--) {
      const g = grains[i];
      if (!g.wet) { // light grains are slowed more by the air than heavy ones
        g.vy += (1.15 - g.vy * (1.5 - g.size * 130)) * dt; g.vx += Math.sin(clock * 3 + g.sway + g.y * 9) * .05 * dt;
        if (g.y > SURFACE) { g.wet = .001; g.pour.hits = (g.pour.hits || 0) + 1 / share; g.vy *= .16; g.vx *= .5; }
      } else { // sinking and dissolving
        g.wet += dt; g.vy += (.045 + g.size * 14 - g.vy) * 3 * dt; g.vx += Math.sin(clock * 2.2 + g.sway * 3 + g.y * 26) * .22 * dt; g.vx *= .985;
        if (g.wet > g.life) { grains[i] = grains[grains.length - 1]; grains.pop(); continue; }
      }
      g.x += g.vx * dt; g.y += g.vy * dt;
    }
    const wet = pourList();
    into('carry', 'flow', { field: s.flow[0], flow: s.flow[0], fade: .14 });
    into('carry', 'dye', { field: s.dye[0], flow: s.flow[0], fade: t < 1 ? .9 : .2 });
    if (pours.some(p => p.wet > .01)) {
      into('pour', 'dye', { field: s.dye[0], pours: wet, amount: [...taste.map(v => v * .21), .5] });
      into('pour', 'flow', { field: s.flow[0], pours: wet, amount: [0, -.034, 0, 0] });
    }
    into('mingle', 'dye', { field: s.dye[0], reset: 0, late: t > 6 ? 5 : 0 }); // by the end no corner is left out
    if (stirred) { into('add', 'flow', { field: s.flow[0], at: stirred.at, size: .07, amount: [...stirred.push, 0, 0] }); stirred = null; }
    run('curl', s.curl[0], { flow: s.flow[0] });
    into('force', 'flow', { flow: s.flow[0], dye: s.dye[0], curl: s.curl[0] });
    run('spread', s.force[0], { flow: s.flow[0] });
    for (let i = 0; i < 16; i++) into('press', 'press', { force: s.force[0], field: s.press[0] });
    into('settle', 'flow', { field: s.press[0], flow: s.flow[0] });
  }
  function pourList() { // x, strength, width, ruffle
    const list = new Float32Array(16).fill(0); for (let i = 0; i < 4; i++) list[i * 4 + 2] = 1;
    pours.forEach((p, i) => list.set([p.at, Math.min(p.wet, 1.4), p.wide * .62, Math.min(p.wet, 1)], i * 4)); return list;
  }
  // powder turns fainter where it passes behind the words, so they stay easy to read
  const clear = y => words.reduce((k, [top, bottom, fade]) => k * (1 - fade * Math.max(0, Math.min(1, (y - top) / .03 + 1, (bottom - y) / .03 + 1))), 1);
  function paint() {
    run('show', null, { dye: sheets.dye[0], tint, was, pours: pourList(), calm: veil });
    if (!grains.length) return;
    gl.useProgram(powder); gl.bindVertexArray(dustShape); gl.bindBuffer(gl.ARRAY_BUFFER, dustData);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(gl.getUniformLocation(powder, 'ratio'), ratio); gl.uniform1f(gl.getUniformLocation(powder, 'tall'), canvas.height);
    for (let taste = 0; taste < 3; taste++) { // two flavours can be in the picture for a moment
      let n = 0;
      for (const g of grains) if (g.taste === taste) { const left = g.wet ? 1 - g.wet / g.life : 1; dust[n * 4] = g.x; dust[n * 4 + 1] = g.y; dust[n * 4 + 2] = g.size * (.45 + .55 * left); dust[n * 4 + 3] = .92 * Math.min(1, left * 1.6) * clear(g.y); n++; }
      if (!n) continue;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, dust, 0, n * 4); gl.uniform3fv(gl.getUniformLocation(powder, 'colour'), POWDER[taste]); 
      for (const haze of [.035, 0]) { gl.uniform1f(gl.getUniformLocation(powder, 'haze'), haze); gl.drawArrays(gl.POINTS, 0, n); } // soft dust first, grains on top
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  let owed = 0;
  function tick(now) {
    frame = 0;
    if (!seen || lost || !sheets) return;
    owed = Math.min(owed + (now - last) / 1000, .05); last = now;
    if (owed >= 1 / 62) { while (owed >= 1 / 62) { step(); owed -= 1 / 60; } paint(); } // same speed on every screen
    frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (seen && !frame && !lost) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  new ResizeObserver(() => { fit(); if (sheets && !lost) paint(); wake(); }).observe(section);
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; wake(); }).observe(section);
  canvas.addEventListener('webglcontextlost', () => { lost = true; canvas.remove(); });

  // The cursor stirs the water
  let from = null;
  section.addEventListener('pointermove', e => {
    const box = canvas.getBoundingClientRect(), x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
    if (from && e.timeStamp - from.t < 200) {
      const cap = v => Math.max(-.22, Math.min(.22, v * 2.2));
      stirred = { at: [x, 1 - y], push: [cap((x - from.x) * ratio), cap(from.y - y)] };
    }
    from = { x, y, t: e.timeStamp };
  }, { passive: true });

  canvas.jump = seconds => { if (!sheets) fit(); for (let i = 0; i < seconds * 60; i++) step(); paint(); }; // for checking single moments
})();
