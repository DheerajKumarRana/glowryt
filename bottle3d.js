/* ---------- 3D bottles ----------
   Draws a Glowryt bottle as a real 3D shape: the outline and wrap-around label come from
   assets/bottle-models.js, and the glass, liquid and cap are lit here.
   Bottle3D(holder, flavour) places a canvas over the flat image in `holder` and returns
   { ready, enter(wait), stop() }, or null when the browser cannot do 3D (the image stays). */
(() => {
  const LOOK = { // liquid in the middle, liquid near the glass, strength of the see-through label
    watermelon: { deep: [.74, .115, .175], light: [.93, .42, .44] },
    matcha: { deep: [.53, .62, .13], light: [.80, .86, .40] },
    lime: { deep: [.83, .825, .775], light: [.95, .95, .915] }
  };
  const FRAME = { width: .40, height: 1.05 }; // space the canvas covers, in bottle heights

  const VERTEX = `#version 300 es
  in vec4 shape; in vec2 slope; // shape: angle, radius, height from top, texture x
  uniform float turn, pitch, press;
  out vec3 normal; out vec2 uv; out float angle; out vec2 spot; // spot: sideways position, distance from the axis
  void main() {
    float a = shape.x + turn;
    float down = shape.z < .0035 ? press * (.0035 - min(shape.z, .0035)) * 1.25 : 0.; // the lid button being punched in
    vec3 p = vec3(sin(a) * shape.y, .5 - shape.z - down, cos(a) * shape.y);
    spot = vec2(p.x, shape.y);
    normal = vec3(sin(a) * slope.x, slope.y, cos(a) * slope.x);
    float c = cos(pitch), s = sin(pitch);
    p.yz = vec2(p.y * c - p.z * s, p.y * s + p.z * c);
    normal.yz = vec2(normal.y * c - normal.z * s, normal.y * s + normal.z * c);
    uv = vec2(shape.w, shape.z); angle = shape.x;
    float w = 1. - p.z / 4.;
    gl_Position = vec4(p.x * 2. / ${FRAME.width.toFixed(3)}, p.y * 2. / ${FRAME.height.toFixed(3)}, -p.z * w, w);
  }`;

  const FRAGMENT = `#version 300 es
  precision highp float;
  in vec3 normal; in vec2 uv; in float angle; in vec2 spot;
  uniform sampler2D label; uniform vec3 deep, light; uniform float turn; uniform bool inside;
  uniform float drop, blend; // drop: seconds since the flavour left the cap, blend: 0 clear water, 1 fully mixed
  out vec4 color;
  float bump(float x, float centre, float width) { float d = (x - centre) / width; return exp(-d * d); }
  float box(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1. - smoothstep(b - soft, b + soft, x)); }
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) { return .5 * noise(p) + .27 * noise(p * 2.1 + 7.) + .15 * noise(p * 4.3 + 3.) + .08 * noise(p * 8.7); }

  // Photo studio seen in the surface: a large window-like softbox left, a slim strip right, a card above
  float studio(vec3 r, float soft) {
    float a = atan(r.x, r.z), tall = smoothstep(.98, .5, abs(r.y));
    float window = box(a, -2.02, -1.22, soft) * mix(.55, 1., smoothstep(-2.02, -1.22, a));
    window *= 1. - .55 * bump(a, -1.80, .035) * step(soft, .1);
    float strip = box(a, 1.60, 1.84, soft) + .30 * box(a, 2.06, 2.14, soft * .6);
    return tall * (window + .85 * strip + .10 * bump(a, .8, .6)) + .55 * smoothstep(.55, .95, r.y);
  }
  // How much flavour has reached this point of the water
  float flavour(float v) {
    if (blend >= 1.) return 1.;
    if (drop <= 0.) return 0.;
    float depth = (v - .31) / .65, x = spot.x / .12;
    float reach = 1.12 * (1. - exp(-drop * 2.3));
    vec2 swirl = vec2(x * 1.7 + .35 * sin(v * 24. - drop * 5.), v * 11. - drop * 2.1);
    float n = clouds(swirl + clouds(swirl * 1.4 + drop) * 1.3);
    float width = .13 + .85 * sqrt(max(depth, 0.)) * min(drop * 1.3, 1.);
    float plume = smoothstep(width, width * .35, abs(x + (n - .5) * .75)) * smoothstep(reach, reach - .28, depth + (n - .5) * .45);
    plume *= smoothstep(.16, .52, n);
    float all = smoothstep(0., 1., blend * 2.25 - depth * .7 - .27 + (n - .5) * .55);
    return clamp(plume * 1.1 + all, 0., 1.);
  }
  void main() {
    vec3 n = normalize(normal);
    float v = uv.y;
    if (inside) n = -n;
    vec3 side = normalize(vec3(n.z, 0., -n.x) + 1e-5);

    // Cut-glass band near the base: rows of small pyramids
    float band = box(v, .886, .962, .004) * (1. - .75 * texture(label, uv).a);
    if (band > 0.) {
      float a = angle * 22. / 6.28318 + v * 34., b = angle * 22. / 6.28318 - v * 34.;
      vec2 f = vec2(fract(a), fract(b)) - .5;
      vec2 push = abs(f.x) > abs(f.y) ? sign(f.x) * vec2(1., -1.) : sign(f.y) * vec2(1., 1.);
      n = normalize(n + band * .22 * (side * push.x + vec3(0., 1., 0.) * push.y));
    }
    bool cap = v < .2185;
    if (cap && v > .006) { // moulded steps round the cap catch the light
      float step1 = v - .047, step2 = v - .137, step3 = v - .199;
      n.y += 60. * (step1 * bump(v, .047, .0026) + step2 * bump(v, .137, .0026) + .8 * step3 * bump(v, .199, .0022)) / .26;
      n = normalize(n);
    } else if (!cap) { // the faint waviness of moulded clear plastic
      n = normalize(n + side * .012 * (noise(vec2(angle * 3., v * 9.)) - .5));
    }
    float facing = clamp(n.z, 0., 1.);
    vec3 r = reflect(vec3(0., 0., -1.), n);
    float fresnel = .04 + .96 * pow(1. - facing, 5.);
    float key = clamp(dot(n, normalize(vec3(-.55, .38, .74))) * .5 + .5, 0., 1.); // wrapped soft light
    float fill = clamp(dot(n, normalize(vec3(.85, .05, .35))), 0., 1.);

    vec4 ink = texture(label, uv); // premultiplied
    vec3 base; float alpha = 1.; float shine;

    if (cap) {                                    // satin polypropylene: soft light sinks in, broad sheen on top
      if (inside) discard;
      float lit = pow(key, 2.1);
      base = mix(vec3(.012, .125, .040), vec3(.115, .50, .165), lit);
      base += vec3(.05, .16, .04) * fill * .55;                                   // green bounce on the far side
      base += vec3(.10, .20, .06) * pow(1. - facing, 2.5) * .55;                  // light passing through the thin edge
      base *= .985 + .03 * noise(vec2(angle * 90., v * 700.));                    // fine moulding grain
      base *= 1. - .45 * (bump(v, .0455, .0012) + bump(v, .1355, .0012) + bump(v, .1975, .0012));
      base *= mix(1., .60, smoothstep(.196, .2135, v));                           // shadow at the tamper ring
      if (n.y > .75) base = mix(base, vec3(.16, .56, .21), .55) * (.62 + .38 * smoothstep(.0, .012, abs(spot.y - .0445)));
      shine = studio(r, .32) * .26 + studio(r, .08) * .16 + .10 * bump(atan(r.x, r.z), -1.34, .07) + fresnel * .25;
      base *= 1. - .30 * smoothstep(.55, 1., n.x);                                // falls into shade on the right
    } else {
      float wave = drop > 0. && blend < 1. ? exp(-drop * 2.2) * .0045 * sin(spot.x * 90. - drop * 26.) : 0.;
      float level = .310 + wave;
      float full = smoothstep(level - .0012, level + .0012, v);     // below the water line
      float taste = full * flavour(v);

      // Drink: light is absorbed along its path, so the middle is deep and the edges glow
      vec3 drink = light * pow(deep / light, vec3(facing * 1.12));
      drink *= .74 + .36 * key;
      drink += light * (.16 * bump(n.x, .50, .22) + .07 * bump(n.x, -.12, .20)) * (.55 + .45 * smoothstep(.95, .4, v)); // gathered light
      drink *= 1. - .16 * smoothstep(.80, .99, v);
      float across = 3.14159 - angle - 2. * turn;                  // print on the far side, faint through the drink
      drink *= 1. - .07 * textureLod(label, vec2(across / 6.28318 + .5, v), 3.5).a * facing;

      // Clear water: mostly see-through, bending bright and dark lines near the walls
      vec3 water = mix(vec3(.86, .93, .95), vec3(1.), key);
      float bend = .34 * bump(abs(n.x), .80, .07) + .16 * bump(n.x, .46, .10);
      float waterAlpha = .17 + .45 * pow(1. - facing, 2.) + bend;
      water = mix(water, vec3(.40, .50, .52), .55 * bump(abs(n.x), .93, .045));

      // Empty neck above the water
      vec3 air = mix(vec3(.84, .87, .86), vec3(1.), key);
      float airAlpha = .13 + .60 * pow(1. - facing, 2.2) + .20 * bump(abs(n.x), .84, .06);
      air *= 1. - .35 * (bump(v, .2205, .0022) + bump(v, .2465, .0024)) - .40 * smoothstep(.226, .2135, v);
      airAlpha += .30 * (bump(v, .2205, .0022) + bump(v, .2465, .0024)) + .35 * smoothstep(.226, .2135, v);

      base = mix(air, mix(water, drink, taste), full);
      alpha = mix(airAlpha, mix(waterAlpha, .985, taste), full);

      // Flavour falling from the cap: a core stream with loose drops around it
      if (!inside && drop > 0. && drop < 1.1 && full < 1.) {
        float on = smoothstep(0., .05, drop) * smoothstep(1.05, .75, drop), fallen = .2135 + drop * .75;
        float core = smoothstep(.021, .009, abs(spot.x + .004 * sin(v * 46. - drop * 14.)) + .007 * noise(vec2(v * 55. - drop * 30., 1.)));
        vec2 q = vec2(spot.x * 62. + 3.7, v * 44. - drop * 24.); q.y += 7. * hash(vec2(floor(q.x), 2.)); vec2 cell = floor(q);
        float size = .10 + .26 * hash(cell + 5.);
        vec2 off = (vec2(hash(cell), hash(cell + 9.)) - .5) * .5;
        float bead = smoothstep(size, size * .72, length((fract(q) - .5 - off) * vec2(1., .92))) * step(.60, hash(cell + 3.)) * step(abs(spot.x), .045);
        float pour = max(core, bead) * on * step(v, fallen);
        base = mix(base, mix(deep, light, .22 + .5 * bump(spot.x, -.006, .006)), pour); alpha = max(alpha, pour);
      }
      float line = bump(v, level, .0015);                            // bright and dark lip of the water surface
      base = mix(base, mix(vec3(.55, .62, .63), deep * .55, taste), .6 * line); alpha = max(alpha, .65 * line);
      base = mix(base, vec3(1.), .30 * bump(v, level + .0035, .0012) * (1. - .5 * taste));

      // Wall of the bottle: thin bright edge, then a fine dark outline
      base = mix(base, vec3(1.), .34 * box(facing, .16, .36, .08));
      float outline = 1. - smoothstep(.02, .15, facing);
      base = mix(base, base * .42, outline); alpha = max(alpha, .75 * outline);
      // Thick clear base
      float foot = smoothstep(.972, .984, v);
      base = mix(base, mix(base, vec3(1.), .35) * (.7 + .5 * bump(n.x, -.3, .3)), foot);

      shine = studio(r, .13) * (.27 + .10 * smoothstep(.9, .3, v)) + fresnel * .30;
      shine += .42 * bump(atan(r.x, r.z), -1.93, .06) + .22 * bump(atan(r.x, r.z), 1.72, .045); // crisp cores of the two lights
      if (inside) { alpha *= .5 * (1. - taste); shine *= .35; }
    }
    base = base * (1. - ink.a) + ink.rgb * (.62 + .46 * key) * (inside ? .6 : 1.);
    alpha = max(alpha, ink.a * (inside ? .10 * (1. - blend) : 1.));
    shine *= 1. - .35 * ink.a;                                       // keep the print readable under the lights
    base = base + (1. - base) * clamp(shine, 0., 1.);
    alpha = max(alpha, clamp(shine, 0., 1.));
    color = vec4(base * alpha, alpha);
  }`;

  function mesh(profile) {
    const around = 96, count = profile.length, rows = [];
    const top = .004;
    // the button that is punched to release the flavour, then the flat lid round it
    rows.push([.0001, -.0095, 0, 1], [.0405, -.0095, 0, 1], [.0415, -.009, .7, .7], [.0418, -.007, 1, 0], [.0418, .0034, 1, 0]);
    rows.push([.043, top, 0, 1], [profile[1] * .8, top, 0, 1]);
    for (let i = 1; i < count; i++) {
      const slope = (profile[Math.min(i + 1, count - 1)] - profile[Math.max(i - 1, 1)]) * count / 2;
      const length = Math.hypot(1, slope);
      rows.push([profile[i], (i + .5) / count, 1 / length, slope / length]);
    }
    rows.push([.0001, .9985, 0, -1]);
    const data = [], index = [];
    rows.forEach(([radius, height, nr, ny]) => {
      for (let j = 0; j <= around; j++) data.push((j / around - .5) * 2 * Math.PI, radius, height, j / around, nr, ny);
    });
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j, b = a + around + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return { data: new Float32Array(data), index: new Uint16Array(index) };
  }
  let shared;

  window.Bottle3D = function (holder, flavour, { lean = 0, story = null } = {}) {
    const models = window.GLOWRYT_BOTTLES;
    const canvas = document.createElement('canvas');
    const gl = models && canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'shape'); gl.bindAttribLocation(program, 1, 'slope');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('3D bottle unavailable:', gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)));
      return null;
    }
    gl.useProgram(program);

    shared = shared || mesh(models.profile);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, shared.data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shared.index, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    const at = name => gl.getUniformLocation(program, name);
    const uTurn = at('turn'), uPitch = at('pitch'), uInside = at('inside'), uPress = at('press'), uDrop = at('drop'), uBlend = at('blend');
    gl.uniform3fv(at('deep'), LOOK[flavour].deep); gl.uniform3fv(at('light'), LOOK[flavour].light);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    canvas.className = 'bottle3d';
    canvas.setAttribute('aria-hidden', 'true');
    let angle = 0, frame = 0, last = 0, began = 0, visible = true, running = false, lost = false, telling = false;

    function resize() {
      const ratio = Math.min(devicePixelRatio || 1, 2) * (telling ? 1.5 : 1); // extra detail while the camera is close
      const h = Math.min(telling ? 2800 : 2048, Math.round(canvas.offsetHeight * ratio)), w = Math.round(h * FRAME.width / FRAME.height);
      if (h && (canvas.height !== h || canvas.width !== w)) { canvas.width = w; canvas.height = h; }
    }
    function draw(pitch, press = 1, drop = 9, blend = 1) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uTurn, angle); gl.uniform1f(uPitch, pitch);
      gl.uniform1f(uPress, press); gl.uniform1f(uDrop, drop); gl.uniform1f(uBlend, blend);
      gl.depthMask(false); gl.cullFace(gl.FRONT); gl.uniform1i(uInside, 1); gl.drawElements(gl.TRIANGLES, shared.index.length, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true); gl.cullFace(gl.BACK); gl.uniform1i(uInside, 0); gl.drawElements(gl.TRIANGLES, shared.index.length, gl.UNSIGNED_SHORT, 0);
    }

    const ENTRANCE = 2600, SPIN = Math.PI * 3; // simple entrance: comes in turning, ends facing front
    const ease = (t, from, to) => { const x = Math.max(0, Math.min((t - from) / (to - from), 1)); return x * x * x * (x * (x * 6 - 15) + 10); };
    let idle = 0;
    function tick(now) {
      frame = 0;
      if (!running || !visible || lost) return;
      const dt = Math.min((now - last) / 1000, .05); last = now;
      const t = Math.max(0, (now - began) / 1000);
      // Afterwards it keeps revolving, a little slower while the front label faces the visitor
      const speed = ease(t, story ? 3.45 : ENTRANCE / 1000 * .62, story ? 4.9 : 3.4);
      idle = (idle + dt * speed * .72 * (1 - .5 * Math.cos(idle))) % (Math.PI * 2);
      if (story && t < 4) tell(t);
      else {
        if (telling) { telling = false; story(1); canvas.style.scale = canvas.style.transform = ''; }
        const left = story ? 0 : Math.pow(1 - Math.min(t * 1000 / ENTRANCE, 1), 3.2);
        angle = idle - SPIN * left;
        resize(); draw(.035 + .30 * left);
      }
      frame = requestAnimationFrame(tick);
    }
    /* The flavour-in-the-cap story, 3.9 seconds:
       0.0 jerks up from below, clear water   0.6 turns 360   1.65 lid punched, camera close
       1.72 flavour drops into the water      2.7 camera back, turns 360 again as the colour spreads */
    function tell(t) {
      telling = true;
      const PUNCH = 1.65, since = t - PUNCH;
      const press = Math.max(0, Math.min(since / .06, 1));
      const close = ease(t, 1.3, 1.72) - ease(t, 2.6, 3.15);
      const zoom = 1 + close * (innerWidth > 900 ? .85 : .55);
      const jolt = since > 0 ? Math.exp(-since * 9) * Math.sin(since * 42) * 1.1 : 0;
      angle = -.45 * (1 - ease(t, 0, .7)) + Math.PI * 2 * (ease(t, .55, 1.5) + ease(t, 2.6, 3.75)) + idle;
      const pitch = .035 + .16 * (1 - ease(t, 0, .7)) + .36 * (ease(t, 1.25, 1.6) - ease(t, 1.8, 2.15));
      if (press && !holder.classList.contains('punched')) holder.classList.add('punched');
      canvas.style.scale = zoom.toFixed(4);
      canvas.style.transform = `translateY(${jolt.toFixed(3)}%)`;
      story(zoom);
      resize(); draw(pitch, press, since - .07, ease(t, 2.35, 3.7));
    }
    const wake = () => { if (running && visible && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }, { rootMargin: '80px' }).observe(holder);
    canvas.addEventListener('webglcontextlost', () => { lost = true; holder.classList.remove('is-3d'); canvas.remove(); });

    const image = new Image();
    image.src = models.labels[flavour];
    const ready = image.decode().then(() => {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      if (lean) canvas.style.rotate = lean + 'deg';
      holder.append(canvas); holder.classList.add('is-3d');
      resize(); draw(.035);
    });

    return {
      ready, canvas,
      get angle() { return angle; },
      face(value) { angle = value; resize(); draw(.035); },
      enter(wait = 0) { began = performance.now() + wait; idle = 0; telling = !!story; holder.classList.remove('punched'); running = true; wake(); },
      still() { running = false; angle = 0; resize(); draw(.035); },
      // for checking single moments of the story
      moment(t) { running = false; tell(t); },
      stop() { running = false; }
    };
  };
})();
