/* ---------- 3D bottles ----------
   A real 3D shape measured from the product photo. The light in the glass comes from that photo too
   (assets/bottle-models.js); the label, cut crystal, cap, plug and water are placed and moved here.
   Bottle3D(holder, flavour) puts a canvas over the flat image in `holder` and returns
   { ready, enter(wait), stop() }, or null when the browser cannot do 3D (the image stays).
   After its entrance a bottle stands still. A passing cursor or finger rocks it, and the water inside sloshes. */
(() => {
  const LOOK = { // drink in the middle, drink near the glass, how much light it stops, concentrate in the cap
    watermelon: { deep: [.90, .40, .27], light: [1.0, .71, .56], body: .97, dose: [.93, .28, .16] },
    matcha: { deep: [.50, .60, .13], light: [.80, .87, .42], body: .97, dose: [.42, .55, .10] },
    lime: { deep: [.965, .95, .70], light: [.995, .99, .90], body: .90, dose: [.96, .84, .22] }
  };
  const FRAME = { width: .40, height: 1.05 }; // space the canvas covers, in bottle heights
  const LEVEL = .456;                         // height of the water line, from the top

  const VERTEX = `#version 300 es
  in vec4 shape; // angle, radius, height from the top, texture x
  uniform float turn, pitch, press, roll, shift;
  out vec2 uv; out float angle; out vec3 spot; // spot: sideways, towards the viewer, radius
  void main() {
    float a = shape.x + turn;
    float down = press * .017 * (1. - smoothstep(.1165, .1185, shape.z)); // the clear top is driven into the collar
    vec3 p = vec3(sin(a) * shape.y, .5 - shape.z - down, cos(a) * shape.y);
    spot = vec3(p.x, p.z, shape.y);
    float c = cos(pitch), s = sin(pitch);
    p.yz = vec2(p.y * c - p.z * s, p.y * s + p.z * c);
    c = cos(roll); s = sin(roll); p.y += .485;                             // rocks on its base
    p.xy = vec2(p.x * c + p.y * s, p.y * c - p.x * s); p.y -= .485; p.x += shift;
    uv = shape.wz; angle = shape.x;
    float w = 1. - p.z / 4.;
    gl_Position = vec4(p.x * 2. / ${FRAME.width.toFixed(3)}, p.y * 2. / ${FRAME.height.toFixed(3)}, -p.z * w, w);
  }`;

  const FRAGMENT = `#version 300 es
  precision highp float;
  in vec2 uv; in float angle; in vec3 spot;
  uniform sampler2D label, plate, facet;
  uniform vec3 deep, light, doseColor; uniform float body;
  uniform float turn, pitch, press, time;
  uniform float drop, blend;        // drop: seconds since the plug opened, blend: 0 clear water, 1 fully mixed
  uniform vec4 water;               // slope sideways, slope front to back, second wave, choppiness
  out vec4 color;
  float bump(float x, float centre, float width) { float d = (x - centre) / width; return exp(-d * d); }
  float box(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1. - smoothstep(b - soft, b + soft, x)); }
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) { return .5 * noise(p) + .27 * noise(p * 2.1 + 7.) + .15 * noise(p * 4.3 + 3.) + .08 * noise(p * 8.7); }
  vec4 print(float a, float v, float blur) {                      // the label covers heights .25 to .85
    vec4 ink = textureLod(label, vec2(a / 6.28318 + .5, (v - .25) / .59961), blur);
    return ink * step(.25, v) * step(v, .8496);
  }
  float surface(float x, float z) {                                // height of the water at a point of its surface
    float r = length(vec2(x, z)) / .086;
    return ${LEVEL} + water.x * x + water.y * z + water.z * (r * r * 1.5 - .6) * .05
      + water.w * (.0024 * sin(x * 62. + time * 9.) + .0018 * sin(z * 70. - time * 11. + x * 34.) + .0005 * sin(x * 150. - time * 16.));
  }
  // How much flavour has reached this point of the water
  float flavour(float v, float x) {
    if (blend >= 1.) return 1.;
    if (drop <= 0.) return 0.;
    float depth = (v - ${LEVEL}) / .52; x /= .11;
    float reach = 1.12 * (1. - exp(-max(drop - .12, 0.) * 2.3));
    vec2 swirl = vec2(x * 1.7 + .35 * sin(v * 24. - drop * 5.), v * 11. - drop * 2.1);
    float n = clouds(swirl + clouds(swirl * 1.4 + drop) * 1.3);
    float width = .15 + .85 * sqrt(max(depth, 0.)) * min(drop * 1.3, 1.);
    float plume = smoothstep(width, width * .35, abs(x + (n - .5) * .75)) * smoothstep(reach, reach - .28, depth + (n - .5) * .45);
    plume *= smoothstep(.16, .52, n);
    float all = smoothstep(0., 1., blend * 2.25 - depth * .7 - .27 + (n - .5) * .55);
    return clamp(plume * 1.1 + all, 0., 1.);
  }
  void main() {
    float v = uv.y, across = clamp(spot.x / max(spot.z, .001), -1., 1.), facing = sqrt(max(1. - across * across, 0.));
    float L = texture(plate, vec2(across * .5 + .5, v)).r;         // the photo's own light at this point of the glass
    vec3 base; float alpha;

    if (v < .1785) {                                               // ---- cap
      base = vec3(L) * vec3(.985, .995, 1.);
      bool dome = v < .1175;
      if (dome) {                                                  // clear top with the flavour chamber inside
        alpha = mix(.80, .97, smoothstep(.72, 1., L)) + .25 * smoothstep(.75, .4, L);
        float room = box(abs(across), -1., .74 - .10 * bump(v, .056, .012), .07), low = .1175 + press * .012;
        float gone = clamp(drop * 1.5, 0., 1.);
        float top = mix(.058, low + .01, gone) + .0012 * sin(across * 9. + drop * 20.) * step(0., drop) * (1. - gone);
        float fill = room * smoothstep(top - .004, top + .006, v);
        base = mix(base, mix(doseColor, vec3(1.), .18) * (.30 + .80 * L), .72 * fill * (.74 + .20 * noise(vec2(across * 5., v * 60.)) + .22 * hash(floor(vec2(across * 40., v * 520.)))));
        base = mix(base, vec3(1.), .12 * fill * bump(v, top + .004, .003));
        alpha = max(alpha, .95 * fill);
        base *= 1. - .30 * press * smoothstep(.095, .1175, v);     // sinks into the shade of the collar
      } else alpha = .985;
      if (v < .012) { base = mix(base, vec3(.93, .95, .96), smoothstep(.10, .5, pitch) * .5); alpha = max(alpha, .9); }
    } else {                                                       // ---- bottle
      // The far wall and what the drink does to the light
      float zf = spot.y, tilt = tan(pitch);
      float x = spot.x, front = v - surface(x, zf), back = v + 2. * zf * tilt - surface(x, -zf);
      float edge = max(fwidth(v), .0004) * 1.2;
      float wet = smoothstep(-edge, edge, front);                  // below the line on the near wall
      float top = (1. - wet) * smoothstep(-edge, edge, back);      // looking down onto the water's surface
      float under = wet * (1. - smoothstep(-edge, edge, back));    // looking up at it from below
      float full = max(wet, top) * step(.23, v);
      float taste = full * flavour(v, x);

      // Cut crystal: facets turn with the bottle and flash as they pass the lights
      float band = box(v, .8185, .9735, .0015), F = .5, spark = 0.;
      if (band > 0.) {
        float h = (v - .8178) / .1557, a = angle / 2.094395 + .5;
        F = texture(facet, vec2(a, h)).r;
        float live = texture(facet, vec2(-a - turn / 1.4 + .37, h)).r;
        spark = band * smoothstep(.70, .95, F * .72 + live * .34) * (.5 + .5 * facing);
        L = clamp(L + band * (F - .5) * 1.30, 0., 1.);
      }
      vec3 glass = vec3(L) * vec3(.985, 1., .995);
      float lines = abs(L - .88);
      alpha = mix(.80, 1., smoothstep(.02, .34, lines));

      // Clear water: a touch brighter, magnifies what is behind it
      vec3 clear = glass * vec3(.955, .985, .99) + .02;
      float clearAlpha = min(alpha + .06, 1.);

      // The drink: deep in the middle where there is most of it, glowing towards the edges
      float path = .30 + .85 * facing;
      vec3 drink = light * pow(deep / light, vec3(path));
      float swirl = clouds(vec2(x * 16. + water.x * 3., v * 9. - time * .12)) - .47;
      drink *= 1. + swirl * (.10 + .30 * min(water.w, 1.));
      drink *= .30 + .82 * L;
      drink += light * (.13 * bump(across, .52, .20) + .06 * bump(across, -.20, .22)) * (1. - band);  // light gathered by the round bottle
      drink = mix(drink, vec3(1.), .60 * smoothstep(.90, 1., L) + .45 * spark);                        // photo highlights sit on top
      drink *= 1. - .12 * smoothstep(.86, 1., v);

      base = mix(glass, mix(clear, drink, taste), full);
      alpha = mix(alpha, mix(clearAlpha, mix(clearAlpha, body, taste), taste), full);

      // Surface of the water
      vec3 face = mix(vec3(.90, .95, .96), light * 1.02, taste);
      float sheen = noise(vec2(x * 60. + time * 2., zf * 30. + time * 1.4));
      base = mix(base, face * (.86 + .24 * sheen * min(water.w * 2., 1.) + .10 * bump(across, -.3, .4)), .78 * top);
      base = mix(base, base * .80 + .1 * light * taste, .55 * under);
      float lip = bump(front, .0006, .0013), rear = bump(back, 0., .0010) * (1. - wet);
      base = mix(base, mix(vec3(.46, .52, .53), deep * .62, taste), .55 * lip + .30 * rear); alpha = max(alpha, .8 * max(lip, rear));
      base = mix(base, vec3(1.), .55 * bump(front, .0036, .0013) * (.55 + .45 * bump(across, -.35, .5)));

      // Bubbles stirred up by the pour and by rocking
      float stir = clamp(max(water.w * 1.1 - .12, drop > .1 && blend < 1. ? .75 * (1. - blend) : 0.), 0., 1.);
      if (stir > 0. && wet > 0.) for (int i = 0; i < 2; i++) {
        float k = float(i); vec2 q = vec2(x * (95. + k * 60.), v * (95. + k * 60.) + time * (5. + k * 2.)); vec2 cell = floor(q);
        vec2 off = (vec2(hash(cell + k), hash(cell + 9.)) - .5) * .5; float size = .10 + .16 * hash(cell + 5.);
        float d = length(fract(q) - .5 - off), near = smoothstep(.34, .0, front) * step(1. - .42 * stir, hash(cell + 3. + k)) * wet;
        base += near * (.42 * bump(d, size, .045) + .5 * bump(length(fract(q) - .5 - off + size * .4), 0., .06)) * (1. - band);
      }

      // The plug: driven out of the neck by the punch, it opens the chamber
      if (v > .2015 && v < .30) {
        float low = .206 + .048 * press, w = .0315 - .004 * smoothstep(low - .012, low, v);
        float in1 = smoothstep(w + .0007, w - .0007, abs(x)) * (1. - smoothstep(low - .0008, low + .0008, v));
        float ax = x / w, legs = v > .222 ? 1. - .62 * (bump(abs(ax), .42, .13)) : 1.;   // open slots between its legs
        float shade = .97 - .26 * ax * ax + .10 * bump(ax, -.45, .14) - .10 * bump(ax, .6, .2);
        shade *= 1. - .22 * smoothstep(.226, .2015, v);
        vec3 plug = vec3(shade) * vec3(.985, .99, 1.);
        float juice = drop > 0. ? .75 * smoothstep(.0, .12, drop) * mix(1., .35, smoothstep(.5, 2.4, drop)) : 0.;
        plug = mix(plug, doseColor * (.5 + .55 * shade), juice * (1. - legs * .72) + .12 * juice);
        base = mix(base, plug * (.55 + .5 * L), in1 * .86 * legs + in1 * juice * (1. - legs) * .8); alpha = max(alpha, in1 * .93);
      }
      // Powder falling from the plug: a dense stream of grains that spreads as it falls, in a soft haze
      if (drop > 0. && drop < 1.15 && full < 1.) {
        float from = .238, on = smoothstep(0., .05, drop) * smoothstep(1.1, .78, drop), fallen = from + drop * 1.1;
        float wide = .010 + .10 * (v - from), aside = abs(x + .004 * sin(v * 30. - drop * 9.)) / wide;
        float core = exp(-aside * aside * 1.3) * (.55 + .75 * noise(vec2(x * 90., v * 38. - drop * 20.)));
        vec2 q = vec2(x * 330. + 3.7, v * 260. - drop * 130.); q.y += 7. * hash(vec2(floor(q.x), 2.)); vec2 cell = floor(q);
        float size = .20 + .26 * hash(cell + 5.);
        vec2 off = (vec2(hash(cell), hash(cell + 9.)) - .5) * .5, at = fract(q) - .5 - off;
        float bead = smoothstep(size, size * .72, length(at * vec2(1., .85))) * step(1. - .85 * exp(-aside * aside * .55), hash(cell + 3.)) * step(aside, 2.6);
        float pour = clamp(core * .62 + bead * .9, 0., 1.) * on * step(from, v) * step(v, fallen) * (1. - wet);
        vec3 syrup = doseColor * (.72 + .50 * hash(cell + 1.)) + .10 * bead;
        base = mix(base, syrup, pour); alpha = max(alpha, pour);
      }

      // Print on the far side shows faintly through; the near print sits on the glass
      float far = 3.14159 - angle - 2. * turn;
      base *= 1. - .10 * print(far - floor(far / 6.28318 + .5) * 6.28318, v, 3.).a * facing * (1. - .6 * taste);
      vec4 ink = texture(label, vec2(angle / 6.28318 + .5, (v - .25) / .59961)) * step(.25, v) * step(v, .8496);
      ink *= .97;
      base = base * (1. - ink.a) + ink.rgb * (.52 + .54 * L);
      base = mix(base, vec3(1.), .30 * ink.a * smoothstep(.95, 1., L));
      alpha = max(alpha, ink.a);
      base += (1. - base) * .50 * spark * (1. - taste) ;
    }
    float rim = 1. - smoothstep(.0, .16, facing);                  // soft edge
    base *= 1. - .22 * rim;
    alpha *= smoothstep(.0, .09, facing + step(v, .012) + step(.985, v));
    base = clamp(base, 0., 1.);
    color = vec4(base * alpha, alpha);
  }`;

  function mesh(profile) {
    const around = 96, count = profile.length, rows = [[.0001, .0012], [profile[1] * .55, .0010], [profile[1] * .9, .0014]];
    for (let i = 1; i < count; i++) rows.push([profile[i], (i + .5) / count]);
    rows.push([.0001, .9995]);
    const data = [], index = [];
    rows.forEach(([radius, height]) => { for (let j = 0; j <= around; j++) data.push((j / around - .5) * 2 * Math.PI, radius, height, j / around); });
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j, b = a + around + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return { data: new Float32Array(data), index: new Uint16Array(index) };
  }
  let shared;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const pictures = {}; // each picture is unpacked once and shared by every bottle
  const picture = src => pictures[src] = pictures[src] || (() => { const i = new Image(); i.src = src; return i.decode().then(() => i); })();

  window.Bottle3D = function (holder, flavour, { lean = 0, story = null, guide = null } = {}) {
    const models = window.GLOWRYT_BOTTLES;
    const canvas = document.createElement('canvas');
    const gl = models && canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'shape');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('3D bottle unavailable:', gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)));
      return null;
    }
    gl.useProgram(program);

    shared = shared || mesh(models.profile);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, shared.data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shared.index, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    const at = {}, look = LOOK[flavour];
    for (const name of ['turn', 'pitch', 'press', 'roll', 'shift', 'time', 'drop', 'blend', 'water']) at[name] = gl.getUniformLocation(program, name);
    for (const [name, value] of [['deep', look.deep], ['light', look.light], ['doseColor', look.dose]]) gl.uniform3fv(gl.getUniformLocation(program, name), value);
    gl.uniform1f(gl.getUniformLocation(program, 'body'), look.body);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    canvas.className = 'bottle3d';
    canvas.setAttribute('aria-hidden', 'true');
    const REST = .05; // the camera looks down very slightly
    let angle = 0, heading = 0, frame = 0, last = 0, began = 0, clock = 0, visible = true, running = false, lost = false, telling = false, arriving = false, kicks = [];

    /* ---- Rocking and sloshing ----
       roll: the bottle leaning (radians, clockwise). slope: tilt of the water against the bottle.
       The water always wants to lie level, but has its own weight, so it lags, overshoots and settles. */
    const move = { roll: 0, rollV: 0, shift: 0, shiftV: 0, turn: 0, slope: 0, slopeV: 0, deep: 0, deepV: 0, second: 0, secondV: 0, chop: 0, push: 0, swirl: 0 };
    const leaning = lean * Math.PI / 180;
    function rock(dt) {
      const steps = Math.max(1, Math.ceil(dt / .006)), h = dt / steps, m = move;
      for (let i = 0; i < steps; i++) {
        const rollA = -46 * m.roll - 3.6 * m.rollV + m.push, shiftA = -46 * m.shift - 4 * m.shiftV + m.push * .10;
        m.rollV += rollA * h; m.roll = clamp(m.roll + m.rollV * h, -.115, .115);
        m.shiftV += shiftA * h; m.shift = clamp(m.shift + m.shiftV * h, -.03, .03);
        const pull = rollA * .5 + shiftA + m.swirl, level = -Math.tan(m.roll + leaning) + pull / 19;
        m.slopeV += (88 * (level - m.slope) - 2.5 * m.slopeV) * h; m.slope = clamp(m.slope + m.slopeV * h, -.95, .95);
        m.deepV += (70 * (-m.deep) - 1.9 * m.deepV + m.rollV * 26) * h; m.deep = clamp(m.deep + m.deepV * h, -.5, .5);
        m.secondV += (230 * (-m.second) - 2.6 * m.secondV + Math.abs(m.slopeV) * 14 * Math.sign(m.secondV || 1)) * h; m.second = clamp(m.second + m.secondV * h, -.4, .4);
        m.push *= Math.exp(-14 * h); m.swirl *= Math.exp(-14 * h);
      }
      m.chop += (Math.min(1.2, Math.abs(m.slopeV) * .20 + Math.abs(m.rollV) * .35) - m.chop) * (1 - Math.exp(-dt * (Math.abs(m.slopeV) * .2 > m.chop ? 9 : 1.5)));
      m.turn += (m.roll * 2.4 - m.turn) * (1 - Math.exp(-dt * 6));
    }
    const settled = () => Math.abs(move.roll) + Math.abs(move.rollV) * .3 < .0012 && Math.abs(move.slope + Math.tan(leaning)) + Math.abs(move.slopeV) * .1 < .0025 && move.chop < .012 && Math.abs(move.second) < .008 && Math.abs(move.push) + Math.abs(move.swirl) < .02;
    function rest() { Object.assign(move, { roll: 0, rollV: 0, shift: 0, shiftV: 0, turn: 0, slope: -Math.tan(leaning), slopeV: 0, deep: 0, deepV: 0, second: 0, secondV: 0, chop: 0, push: 0, swirl: 0 }); }
    rest();

    function resize() {
      const ratio = Math.min(devicePixelRatio || 1, 2) * (telling ? 1.4 : 1); // extra detail while the camera is close
      const h = Math.min(telling ? 2600 : 2048, Math.round(canvas.offsetHeight * ratio)), w = Math.round(h * FRAME.width / FRAME.height);
      if (h && (canvas.height !== h || canvas.width !== w)) { canvas.width = w; canvas.height = h; }
    }
    function draw(pitch = REST, press = 1, drop = 9, blend = 1) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(at.turn, angle + move.turn); gl.uniform1f(at.pitch, pitch); gl.uniform1f(at.roll, move.roll); gl.uniform1f(at.shift, move.shift);
      gl.uniform1f(at.press, press); gl.uniform1f(at.drop, drop); gl.uniform1f(at.blend, blend); gl.uniform1f(at.time, clock % 600);
      gl.uniform4f(at.water, move.slope, move.deep, move.second, move.chop);
      gl.drawElements(gl.TRIANGLES, shared.index.length, gl.UNSIGNED_SHORT, 0);
    }

    const ENTRANCE = 2.6, SPIN = Math.PI * 3; // simple entrance: comes in turning, ends facing front
    const ease = (t, from, to) => { const x = clamp((t - from) / (to - from), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
    // Nudges given during the entrance: [second, strength]. The jerk on landing, the punch, then a shake to mix
    const NUDGES = guide ? [[3.5, 9], [3.75, -11], [6.41, 5], [7.9, 17], [8.1, -27], [8.3, 27], [8.5, -27], [8.7, 27], [8.9, -18], [9.1, 8]] : story ? [[.36, 9], [.56, -12], [1.66, 5], [2.72, 17], [2.92, -27], [3.12, 27], [3.32, -18], [3.52, 8]] : [[.5, 10], [1.1, -9]];
    const STORY = guide ? 10.4 : 4;
    function tick(now) {
      frame = 0;
      if (!running || !visible || lost) return;
      const dt = Math.min((now - last) / 1000, .05); last = now; clock += dt;
      const t = Math.max(0, (now - began) / 1000);
      while (arriving && kicks.length && t >= kicks[0][0]) move.push += kicks.shift()[1];
      rock(dt);
      if (arriving && guide && t < STORY) explain(t);
      else if (arriving && story && t < STORY) tell(t);
      else if (arriving && !story && !guide && t < ENTRANCE) {
        const left = Math.pow(1 - t / ENTRANCE, 3.2);
        angle = -SPIN * left; resize(); draw(REST + .22 * left);
      } else {
        if (telling) { telling = false; story?.(1); canvas.style.scale = canvas.style.transform = ''; }
        arriving = false; angle = heading;
        if (settled()) { rest(); resize(); draw(); return; } // stands still until it is touched again
        resize(); draw();
      }
      frame = requestAnimationFrame(tick);
    }
    /* The flavour-in-the-cap story, 4 seconds, as in the product video:
       0.0 jerks up from below, clear water   0.6 turns 360   1.65 top struck: it sinks, the plug drops through the neck
       1.72 concentrate falls into the water  2.7 camera back, shaken and turned 360 while the colour spreads */
    function tell(t) {
      telling = true;
      const PUNCH = 1.65, since = t - PUNCH;
      const press = since < 0 ? 0 : Math.min(since / .07, 1) + Math.exp(-since * 11) * Math.sin(since * 44) * .10;
      const close = ease(t, 1.2, 1.62) - ease(t, 2.6, 3.15);
      const zoom = 1 + close * (innerWidth > 900 ? .85 : .55);
      const jolt = since > 0 ? Math.exp(-since * 9) * Math.sin(since * 42) * 1.1 : 0;
      angle = -.45 * (1 - ease(t, 0, .7)) + Math.PI * 2 * (ease(t, .55, 1.45) + ease(t, 2.6, 3.8)) - Math.PI * 4;
      const pitch = REST + .12 * (1 - ease(t, 0, .7)) + .13 * (ease(t, 1.2, 1.55) - ease(t, 1.9, 2.4));
      if (since > 0 && !holder.classList.contains('punched')) holder.classList.add('punched');
      canvas.style.scale = zoom.toFixed(4);
      canvas.style.transform = `translateY(${jolt.toFixed(3)}%)`;
      story(zoom);
      resize(); draw(pitch, press, since - .06, ease(t, 2.35, 3.75));
    }
    /* The same story told slowly, in three steps with instructions beside it (the "Meet Glowryt" panel):
       0 the cap and its powder   3.0 the clear water   5.8 pressed at 6.4, powder falls, shaken from 7.9 */
    function explain(t) {
      telling = true;
      const since = t - 6.4, press = since < 0 ? 0 : Math.min(since / .07, 1) + Math.exp(-since * 11) * Math.sin(since * 44) * .10;
      const cap = ease(t, .1, 1.1) - ease(t, 2.8, 3.7), water = ease(t, 2.8, 3.7) - ease(t, 5.2, 6.1), punch = ease(t, 5.2, 6.1) - ease(t, 7.2, 8);
      const zoom = 1 + .75 * cap + .55 * water + .65 * punch;
      const focus = 4 + 58 * (ease(t, 2.8, 3.7) - ease(t, 5.2, 6.1)) + 14 * ease(t, 5.2, 6.1);
      angle = -.5 * (1 - ease(t, 0, 1.2)) + .16 * Math.sin(t * 1.5) * (1 - ease(t, 5, 6)) + Math.PI * 2 * (ease(t, 8, 10) - 1);
      canvas.style.transformOrigin = `50% ${focus.toFixed(2)}%`;
      canvas.style.scale = zoom.toFixed(4);
      canvas.style.transform = `translateY(${(since > 0 ? Math.exp(-since * 9) * Math.sin(since * 42) * 1.1 : 0).toFixed(3)}%)`;
      guide(t < 3.1 ? 0 : t < 5.7 ? 1 : 2);
      resize(); draw(REST + .10 * cap + .10 * punch, press, since - .06, ease(t, 7.6, 9.6));
    }
    const wake = () => { if (running && visible && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }, { rootMargin: '80px' }).observe(holder);
    canvas.addEventListener('webglcontextlost', () => { lost = true; holder.classList.remove('is-3d'); canvas.remove(); });

    /* ---- The cursor moves the bottle like the fruit around it ---- */
    const pointer = { x: 0, y: 0, time: 0 };
    function stir(e) {
      const dt = (e.timeStamp - pointer.time) / 1000, dx = e.clientX - pointer.x;
      Object.assign(pointer, { x: e.clientX, y: e.clientY, time: e.timeStamp });
      if (!running || !visible || telling || still.matches || dt <= 0 || dt > .2) return;
      const box = canvas.getBoundingClientRect(), tall = canvas.offsetHeight / FRAME.height;
      const x = (e.clientX - box.left - box.width / 2) / tall, y = (e.clientY - box.top) / box.height;
      if (y < -.05 || y > 1.05) return;
      const near = Math.exp(-Math.pow(Math.max(0, Math.abs(x) - .11) / .09, 2));
      if (near < .02) return;
      const speed = clamp(dx / tall / dt, -5, 5), height = 1.25 - .8 * clamp(y, 0, 1); // easier to rock from the top
      const nudge = speed * near * height;
      move.push = clamp(move.push + nudge * .12, -.6, .6);  // the bottle itself barely leans
      move.swirl = clamp(move.swirl + nudge * .8, -4, 4);   // the water inside still ripples
      wake();
    }
    addEventListener('pointermove', stir, { passive: true });

    const ready = Promise.all([models.labels[flavour], models.plate, models.facet].map(picture)).then(images => {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      images.forEach((image, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, unit === 1 ? gl.CLAMP_TO_EDGE : gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        gl.uniform1i(gl.getUniformLocation(program, ['label', 'plate', 'facet'][unit]), unit);
      });
      if (lean) canvas.style.rotate = lean + 'deg';
      holder.append(canvas); holder.classList.add('is-3d');
      resize(); draw();
    });
    addEventListener('resize', () => { if (holder.classList.contains('is-3d') && !lost && !frame) { resize(); draw(); } });

    return {
      ready, canvas, move,
      get angle() { return angle; },
      get moving() { return !!frame; },
      face(value) { angle = value; resize(); draw(); },
      enter(wait = 0, from = 0) { began = performance.now() + wait - from * 1000; rest(); arriving = true; telling = !!(story || guide); kicks = NUDGES.filter(k => k[0] >= from); holder.classList.remove('punched'); running = true; wake(); },
      // turned by something else, such as the page scroll; the water swings a little with it
      turn(value) { move.swirl = clamp(move.swirl + (value - heading) * 6, -4, 4); heading = value; running = true; wake(); },
      still() { running = false; angle = 0; rest(); resize(); draw(); },
      // for checking single moments
      moment(t) { running = false; clock = t; (guide ? explain : tell)(t); },
      pose(state) { running = false; Object.assign(move, state); clock = 1; resize(); draw(); },
      stop() { running = false; }
    };
  };
})();
