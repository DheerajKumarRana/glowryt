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
  const MILK = [.985, .97, .93]; // the powder is milky white whatever the flavour; the colour comes as it mixes
  const GLASS = { // the same, for the clear glass version (hero)
    watermelon: { deep: [.80, .17, .13], light: [1.0, .60, .47], body: .88, dose: MILK },
    matcha: { deep: [.25, .43, .07], light: [.68, .82, .30], body: .88, dose: MILK },
    lime: { deep: [.24, .66, .20], light: [.74, .98, .50], body: .93, dose: MILK, print: .50, wall: .17 } // print: how light the green lettering is, wall: how much light the clear glass holds
  };
  const FRAME = { width: .40, height: 1.05 }; // space the canvas covers, in bottle heights
  const LEVEL = .456;                         // height of the water line, from the top

  const VERTEX = `#version 300 es
  in vec4 shape; // angle, radius, height from the top, texture x
  uniform float turn, pitch, press, roll, shift, twist;
  out vec2 uv; out float angle; out vec3 spot; // spot: sideways, towards the viewer, radius
  void main() {
    float a = shape.x + turn + twist * step(shape.z, .0425);                 // only the lid twists, not the rest of the cap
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

  const COMMON = `#version 300 es
  precision highp float;
  in vec2 uv; in float angle; in vec3 spot;
  uniform sampler2D label, plate, facet;
  uniform vec3 deep, light, doseColor; uniform float body, tint, wall;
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
`;

  // The painted version, used in the smaller bottles further down the page
  const PAINTED = `  void main() {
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

  /* The glass version (hero): matched to the product film. Built in layers from the back to the front,
     so what is behind the bottle shows through the clear glass, the frosted cap and a little of the drink. */
  const CLEAR = `
  vec4 pile = vec4(0.);
  void lay(vec3 c, float k) { k = clamp(k, 0., 1.); pile = pile * (1. - k) + vec4(clamp(c, 0., 1.) * k, k); }
  // Beads of cold water on the glass: a bright spot in each, a darker lower edge
  void beads(vec2 p, float many, vec3 shade, float strength) {
    vec2 cell = floor(p), off = (vec2(hash(cell + 2.), hash(cell + 11.)) - .5) * .55;
    float size = .09 + .24 * pow(hash(cell + 5.), 2.5), on = step(1. - many, hash(cell + 3.)) * strength;
    vec2 q = (fract(p) - .5 - off) / size; float d = length(q), soft = max(fwidth(p.y) / size, .12);
    float inside = 1. - smoothstep(1. - soft, 1. + soft, d);
    lay(shade, on * inside * .34 * smoothstep(.2, 1., d) * smoothstep(-.4, .9, q.y));
    lay(vec3(1.), on * inside * (.16 + .75 * smoothstep(.62, .1, length(q - vec2(.28, -.30)))));
  }
  // Fizz: fine bright bubbles that gather in drifts and rise
  float fizz(vec2 p, float scale, float speed, float seed) {
    vec2 q = p * scale; q.y += time * speed; vec2 cell = floor(q);
    vec2 off = (vec2(hash(cell + seed), hash(cell + seed + 9.)) - .5) * .7;
    float drift = smoothstep(.34, .72, noise(vec2(p.x * 26. + seed, p.y * 13. + time * speed * .10)));
    float size = .07 + .13 * pow(hash(cell + seed + 5.), 2.), on = step(1. - .62 * drift, hash(cell + seed + 3.));
    float d = length(fract(q) - .5 - off), soft = max(fwidth(p.y) * scale, .04);
    return on * (1. - smoothstep(size, size + soft, d)) * (.45 + .55 * hash(cell + seed + 7.)) * (.75 + .25 * sin(time * 2.4 + 40. * hash(cell)));
  }
  void main() {
    float v = uv.y, across = clamp(spot.x / max(spot.z, .001), -1., 1.), facing = sqrt(max(1. - across * across, 0.));
    float L = texture(plate, vec2(across * .5 + .5, v)).r, x = spot.x;
    float shine = smoothstep(.90, 1., L), dark = smoothstep(.80, .22, L);
    vec3 shade = min(deep * .20, vec3(.16, .10, .06)), warm = vec3(1., .955, .955);

    if (v < .1785) {                                               // ---- cap: frosted, lit from the right
      vec3 frost = vec3(.935, .905, .935) * (.80 + .20 * facing + .10 * bump(across, .55, .28));
      if (v < .1175) {
        lay(frost, .46);
        // the chamber inside, with the flavour waiting in it
        float low = .1175 + press * .012, gone = clamp(drop * 1.5, 0., 1.);
        float cup = box(across, -.70, .70, .05) * box(v, .040, .112, .003);
        lay(vec3(.60, .58, .62), cup * (.20 + .30 * smoothstep(.35, .75, noise(vec2(across * 3.2 + 4., v * 34.)))));
        lay(vec3(.42, .41, .45), box(abs(across), .50, .70, .05) * box(v, .062, .084, .004) * .38);
        lay(vec3(1.), .55 * cup * bump(across, .34, .07) * box(v, .048, .100, .010));
        float top = mix(.056, low + .01, gone) + .0012 * sin(across * 9. + drop * 20.) * step(0., drop) * (1. - gone);
        float powder = box(across, -.66, .66, .06) * smoothstep(top - .002, top + .003, v) * step(v, low) * (1. - gone);
        lay(doseColor * (.62 + .34 * L + .20 * (hash(floor(vec2(across * 46., v * 560.))) - .5)), .90 * powder);
        // the clear outer wall
        lay(vec3(.50, .47, .52), .42 * smoothstep(.90, .55, L) + .16 * bump(v, .0375, .0016) + .22 * bump(v, .1150, .0020));
        lay(vec3(1.), .62 * shine * smoothstep(.0, .25, facing) + .34 * bump(v, .0335, .0016) + .30 * bump(v, .0415, .0013));
        lay(warm, .75 * bump(across, .80, .055) + .42 * bump(across, -.84, .045));
        float across0 = sin(angle) * spot.z;                       // the grip bar across the top
        if (v < .0125) {
          lay(frost * 1.03, .40 + .40 * smoothstep(.040, .056, spot.z));
          lay(vec3(.55, .52, .57), .45 * bump(spot.z, .0505, .0018));
          lay(vec3(.99, .97, .99), .80 * (1. - smoothstep(.0105, .0120, abs(across0))) * step(spot.z, .050));
          lay(vec3(.50, .47, .53), .50 * (bump(across0, .0118, .0012) + bump(across0, -.0118, .0012)) * step(spot.z, .050));
        } else if (v < .0425) {                                    // the lid's side: ends of the bar and moulded marks, so its turning shows
          float tab = 1. - smoothstep(.0108, .0122, abs(across0));
          lay(vec3(1.), .42 * tab * step(v, .034));
          lay(vec3(.46, .43, .49), .42 * (bump(across0, .0118, .0013) + bump(across0, -.0118, .0013)) * step(v, .034));
          float mark = angle * 9. / 3.14159; lay(vec3(.50, .47, .53), .20 * smoothstep(.36, .47, abs(fract(mark) - .5)) * step(.014, v));
          lay(vec3(1.), .16 * smoothstep(.55, .8, noise(vec2(angle * 2.2, v * 40.))));
        }
        lay(vec3(.42, .39, .44), .34 * press * smoothstep(.100, .1175, v));
      } else {                                                     // ribbed collar, thicker and whiter
        lay(frost, .88);
        lay(vec3(.56, .53, .58), .55 * smoothstep(.93, .60, L));
        lay(vec3(1.), .50 * shine * facing);
        lay(warm, .55 * bump(across, .76, .07) + .22 * bump(across, -.80, .05));
      }
    } else {                                                       // ---- bottle
      float zf = spot.y, tilt = tan(pitch), front = v - surface(x, zf), back = v + 2. * zf * tilt - surface(x, -zf);
      float edge = max(fwidth(v), .0004) * 1.2, wet = smoothstep(-edge, edge, front);
      float top = (1. - wet) * smoothstep(-edge, edge, back), under = wet * (1. - smoothstep(-edge, edge, back));
      float full = max(wet, top) * step(.23, v);
      float band = box(v, .8185, .9735, .0025), foot = smoothstep(.8185, .90, v);
      float taste = full * flavour(v, x), cloud = 1. - smoothstep(.15, .85, blend);

      lay(vec3(.93, .97, .95), wall + .05 * wet);                   // the far wall
      // Water, then the drink: thin and glowing at the sides, deep in the middle, clear again in the cut base
      vec3 drink = light * pow(deep / light, vec3(.18 + .86 * facing));
      float wisp = clouds(vec2(x * 17. + water.x * 3., v * 8.5 - time * .05)), high = smoothstep(${LEVEL} + .20, ${LEVEL}, v);
      drink = mix(drink, light * 1.04, clamp((wisp - .40) * 1.7, 0., .62) + .22 * high);
      drink *= .86 + .20 * L;
      float thick = body * mix(1., .30, foot) * (.84 + .16 * facing);
      lay(vec3(.90, .96, .95), .10 * full * (1. - taste));
      lay(drink, taste * mix(thick, 0., cloud * step(0., drop)));
      if (drop > 0.) lay(doseColor * (.90 + .12 * (wisp - .4)), full * cloud * mix(.80, .30, foot) * smoothstep(.55 + .9 * (v - ${LEVEL}) + .5 * (wisp - .4), 1.25 + .9 * (v - ${LEVEL}) + .5 * (wisp - .4), drop)); // the water turns milky, from the top down
      if (taste > 0. && cloud > 0.) {                              // flavour still billowing, before it dissolves
        float puff = clouds(vec2(x * 34. + .8 * sin(v * 20.), v * 30. - drop * 1.6)), lit = clouds(vec2(x * 34. + .8 * sin(v * 20.) - .16, v * 30. - drop * 1.6 + .22));
        lay(doseColor * (.62 + .62 * puff) + .9 * (puff - lit) + .04, taste * .96 * cloud);
      }
      // The water's surface: a thin bright skin with a dark line under it
      vec3 skin = mix(vec3(.88, .95, .94), light, taste);
      lay(skin * (.80 + .30 * noise(vec2(x * 60. + time, zf * 30.))), .55 * top);
      lay(shade, .30 * under);
      lay(mix(vec3(.30, .38, .36), deep * .55, taste), .62 * bump(front, .0010, .0013) + .35 * bump(back, 0., .0010) * (1. - wet));
      lay(mix(vec3(1.), light + .18, .35), .80 * bump(front, -.0010, .0011) * (.45 + .55 * bump(across, .30, .55)) + .30 * bump(front, .0042, .0014));
      // Fizz, livelier just after the pour
      float lively = wet * (.25 + .75 * blend) * smoothstep(.002, .03, front) * (1. - .75 * band) * smoothstep(.0, .35, facing) * (.25 + .75 * smoothstep(.0034, .0016, fwidth(v)));
      if (lively > 0.) {
        float f = fizz(vec2(x, v), 120., 1.1, 1.) * .95 + fizz(vec2(x * 1.1 + .3, v), 190., 1.3, 17.) * .80 + fizz(vec2(x * 1.2 + .7, v), 74., 1., 31.) * .70;
        lay(mix(vec3(1.), light, .22) + .05, lively * f * .92);
        lay(light + .12, lively * .13 * smoothstep(.45, .75, noise(vec2(x * 30., v * 15. + time * .11))));
      }
      // The plug in the neck: frosted, stepped, slotted at its foot. The punch drives it down
      float low = .206 + .060 * press;
      if (v < .30) {
        float w = .0400 - .0055 * smoothstep(low - .030, low - .028, v) - .0045 * smoothstep(low - .013, low - .011, v), ax = x / w;
        float in1 = smoothstep(w + .0008, w - .0008, abs(x)) * (1. - smoothstep(low - .0008, low + .0008, v));
        float slot = smoothstep(low - .012, low - .010, v) * bump(ax, -.12, .20);
        float tone = .90 - .26 * ax * ax + .14 * bump(ax, .50, .16) - .16 * bump(v, low - .0285, .0018) - .16 * bump(v, low - .0115, .0014);
        float juice = drop > 0. ? .85 * smoothstep(.0, .10, drop) * mix(1., .12, smoothstep(.5, 2.2, drop)) : 0.;
        lay(mix(vec3(.96, .935, .955) * tone, doseColor * (.55 + .5 * tone), juice * .8), in1 * (.70 - .55 * slot));
      }
      if (drop > 0. && drop < 1.15 && full < 1.) {                 // flavour pouring out of it
        float from = low - .012, on = smoothstep(0., .05, drop) * smoothstep(1.1, .80, drop), fallen = from + drop * 1.1;
        float wide = .024 + .075 * (v - from), aside = abs(x + .003 * sin(v * 30. - drop * 9.)) / wide;
        float torn = clouds(vec2(x * 60., v * 24. - drop * 15.)); aside *= .72 + .75 * torn;
        float mass = smoothstep(1.35, .35, aside) * (.70 + .55 * noise(vec2(x * 170., v * 80. - drop * 40.)));
        vec2 q = vec2(x * 420. + 3.7, v * 330. - drop * 150.); q.y += 7. * hash(vec2(floor(q.x), 2.)); vec2 cell = floor(q);
        vec2 off = (vec2(hash(cell + 6.), hash(cell + 13.)) - .5) * .6; float size = .12 + .22 * hash(cell + 8.);
        float grain = smoothstep(size, size * .5, length(fract(q) - .5 - off)) * step(1. - .75 * exp(-aside * aside * 1.1), hash(cell + 3.)) * step(aside, 2.2);
        lay(doseColor * (.80 + .12 * hash(cell + 1.) + .26 * (torn - .4)) + .06 * grain, clamp(mass * 1.05 + grain * .7, 0., 1.) * on * step(from, v) * step(v, fallen) * (1. - wet));
      }

      // The far side's print, faint through the bottle
      float far = 3.14159 - angle - 2. * turn;
      lay(shade, .22 * print(far - floor(far / 6.28318 + .5) * 6.28318, v, 3.).a * facing * (1. - .8 * taste));

      // Cut crystal: clear facets, dark on one side and bright on the other, flashing as they turn
      if (band > 0.) {
        float h = (v - .8178) / .1557, a = angle / 2.094395 + .5;
        float F = texture(facet, vec2(a, h)).r, B = texture(facet, vec2(-a - turn / 1.4 + .37, h)).r;
        vec3 inner = mix(vec3(.86, .93, .89), light, .45 * taste);
        lay(shade * 1.2, band * .50 * smoothstep(.42, .12, B));
        lay(inner, band * .34 * smoothstep(.50, .85, B));
        lay(shade, band * .66 * smoothstep(.46, .12, F));
        lay(mix(inner, vec3(1.), .75), band * .88 * smoothstep(.50, .84, F));
        lay(vec3(1.), band * .95 * smoothstep(.70, .95, F * .72 + B * .34) * (.4 + .6 * facing));
        lay(light + .25, band * .55 * bump(v, .962, .030) * bump(across, .0, .42) * (.45 + .8 * F)); // light pooling in the base
      }
      if (v > .9735) {                                             // thick clear foot
        lay(vec3(.92, .97, .95), .30);
        lay(vec3(1.), .75 * bump(v, .9850, .0035) * (.35 + .65 * facing) + .3 * shine);
        lay(shade, .45 * bump(v, .9765, .0022) + .40 * bump(v, .9930, .0030));
        lay(light + .28, .55 * bump(across, .02, .34));
      }

      // Print
      vec4 ink = texture(label, vec2(angle / 6.28318 + .5, (v - .25) / .59961)) * step(.25, v) * step(v, .8496);
      if (v > .640 && v < .778) { float solid = smoothstep(.45, .80, ink.a); ink *= solid; } // printed straight on the glass, no patch behind it
      if (ink.a > .004) {
        vec3 dye = ink.rgb / ink.a; dye *= mix(vec3(1.), vec3(tint * .55, tint * 1.45, tint * .75), step(tint, .99) * smoothstep(.03, .10, dye.g - max(dye.r, dye.b)));
        lay(dye * (.80 + .16 * L), ink.a * .98);
      }

      // Near wall of the glass: dark refracted lines at the sides, long reflections, bright edges
      float clean = 1. - .85 * band;
      lay(shade, dark * .62 * clean);
      lay(vec3(1.), shine * .30 * clean * (1. - .6 * taste) * (1. - .75 * ink.a));
      float broken = .70 + .30 * noise(vec2(3., v * 22.)), body1 = smoothstep(.232, .262, v);
      lay(warm, clean * body1 * broken * (1. - .55 * ink.a) * (.62 * bump(across, .735, .042) + .30 * bump(across, .60, .025) + .40 * bump(across, -.83, .030)));
      lay(vec3(1.), clean * .20 * body1 * bump(across, -.52, .13) * smoothstep(.95, .3, v));
      lay(vec3(1.), .55 * pow(1. - facing, 3.) * (1. - .5 * band));
      if (v < .232) {                                              // ring and lip of the neck
        lay(vec3(1.), .62 * (bump(v, .1905, .0020) + bump(v, .2010, .0014) + bump(v, .2265, .0022)) * (.4 + .6 * facing));
        lay(shade * 1.6, .40 * (bump(v, .1955, .0016) + bump(v, .2050, .0016) + bump(v, .2225, .0016)));
        lay(warm, .55 * bump(across, .66, .06) + .35 * bump(across, -.70, .05));
      }
      float cold = smoothstep(.235, .27, v) * (1. - smoothstep(.80, .82, v)) * (1. - .8 * ink.a) * smoothstep(.0040, .0018, fwidth(v));
      vec2 wrap = vec2(angle * .095, v);
      beads(wrap * 74., .20, shade, cold); beads(wrap * 128. + 5., .24, shade, cold * .9);
    }
    float rim = smoothstep(.0, .10, facing + step(v, .0125) + step(.985, v));
    color = pile * rim;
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
  let shared, first;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const pictures = {}; // each picture is unpacked once and shared by every bottle
  const picture = src => pictures[src] = pictures[src] || (() => { const i = new Image(); i.src = src; return i.decode().then(() => i); })();

  window.Bottle3D = function (holder, flavour, { lean = 0, story = false, guide = null, glass = false } = {}) {
    const models = window.GLOWRYT_BOTTLES;
    const canvas = document.createElement('canvas');
    const gl = models && canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;

    // The graphics driver builds the material in the background: asking for the result too early would freeze the page.
    // The first bottle, the one people see first, is built before the others start
    const program = gl.createProgram(), background = gl.getExtension('KHR_parallel_shader_compile');
    const build = () => {
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, COMMON + (glass ? CLEAR : PAINTED)]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
      }
      gl.bindAttribLocation(program, 0, 'shape');
      gl.linkProgram(program);
      return new Promise(done => {
        const check = () => !background || gl.isContextLost() || gl.getProgramParameter(program, background.COMPLETION_STATUS_KHR) ? done() : setTimeout(check, 16);
        setTimeout(check);
      }).then(() => {
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) return true;
        if (!gl.isContextLost()) console.warn('3D bottle unavailable:', gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)));
        return false;
      });
    };
    const built = first ? first.then(build) : first = build();

    shared = shared || mesh(models.profile);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, shared.data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shared.index, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    const at = {}, look = (glass ? GLASS : LOOK)[flavour];
    let usable = false, wanted = false;
    function prepare() {
      gl.useProgram(program);
      for (const name of ['turn', 'pitch', 'press', 'roll', 'shift', 'twist', 'time', 'drop', 'blend', 'water']) at[name] = gl.getUniformLocation(program, name);
      for (const [name, value] of [['deep', look.deep], ['light', look.light], ['doseColor', look.dose]]) gl.uniform3fv(gl.getUniformLocation(program, name), value);
      for (const [name, value] of [['body', look.body], ['tint', look.print ?? 1], ['wall', look.wall ?? .07]]) gl.uniform1f(gl.getUniformLocation(program, name), value);
      usable = true;
    }
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    canvas.className = 'bottle3d';
    canvas.setAttribute('aria-hidden', 'true');
    const REST = .05; // the camera looks down very slightly
    let angle = 0, heading = 0, frame = 0, last = 0, began = 0, clock = 0, visible = true, running = false, lost = false, telling = false, arriving = false, fizzing = false, twist = 0, kicks = [];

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
      const ratio = Math.min(devicePixelRatio || 1, 2) * (telling ? (glass ? 2.2 : 1.4) : 1); // extra detail while the camera is close
      const h = Math.min(telling ? 2600 : 2048, Math.round(canvas.offsetHeight * ratio)), w = Math.round(h * FRAME.width / FRAME.height);
      if (h && (canvas.height !== h || canvas.width !== w)) { canvas.width = w; canvas.height = h; }
    }
    function draw(pitch = REST, press = 1, drop = 9, blend = 1) {
      if (!usable) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(at.turn, angle + move.turn); gl.uniform1f(at.pitch, pitch); gl.uniform1f(at.roll, move.roll); gl.uniform1f(at.shift, move.shift);
      gl.uniform1f(at.twist, twist); gl.uniform1f(at.press, press); gl.uniform1f(at.drop, drop); gl.uniform1f(at.blend, blend); gl.uniform1f(at.time, clock % 600);
      gl.uniform4f(at.water, move.slope, move.deep, move.second, move.chop);
      gl.drawElements(gl.TRIANGLES, shared.index.length, gl.UNSIGNED_SHORT, 0);
    }

    const ENTRANCE = 2.6, SPIN = Math.PI * 3; // simple entrance: comes in turning, ends facing front
    const ease = (t, from, to) => { const x = clamp((t - from) / (to - from), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
    // Nudges given during the entrance: [second, strength]. The jerk on landing, the punch, then a shake to mix
    const NUDGES = guide ? [[3.5, 9], [3.75, -11], [6.41, 5], [7.9, 17], [8.1, -27], [8.3, 27], [8.5, -27], [8.7, 27], [8.9, -18], [9.1, 8]] : story ? [[.36, 9], [.56, -12], [3.9, 6], [4.2, -8], [4.5, 5]] : [[.5, 10], [1.1, -9]];
    const STORY = guide ? 10.4 : 5.6;
    function tick(now) {
      frame = 0;
      if (!running || !visible || lost) return;
      if (fizzing && now - last < 30) { frame = requestAnimationFrame(tick); return; } // only the fizz is moving: half the frames will do
      const dt = Math.min((now - last) / 1000, .05); last = now; clock += dt; fizzing = false;
      const t = Math.max(0, (now - began) / 1000);
      while (arriving && kicks.length && t >= kicks[0][0]) move.push += kicks.shift()[1];
      rock(dt);
      if (arriving && guide && t < STORY) explain(t);
      else if (arriving && story && t < STORY) film(t);
      else if (arriving && !story && !guide && t < ENTRANCE) {
        const left = Math.pow(1 - t / ENTRANCE, 3.2);
        angle = -SPIN * left; resize(); draw(REST + .22 * left);
      } else {
        if (telling) { telling = false; twist = 0; canvas.style.scale = canvas.style.transform = canvas.style.maskImage = ''; }
        arriving = false; angle = heading;
        if (settled()) { // stands still until it is touched again
          rest();
          fizzing = glass && !still.matches;
          if (!fizzing) { resize(); draw(); return; }
        }
        resize(); draw();
      }
      frame = requestAnimationFrame(tick);
    }
    /* The hero's opening, shot like the product film. The bottle itself does not turn:
       0.0 rises   0.6 camera closes in on the cap, from above   1.3 the lid twists, the rest of the cap holds still
       2.5 the lid sinks, white powder pours into clear water   3.0 camera draws back while the water clouds milky
       3.9 the cloud takes on the colour of the flavour */
    function film(t) {
      telling = true;
      const near = ease(t, .6, 1.35), away = ease(t, 2.75, 4.5), close = near - away, wide = innerWidth > 900, focus = 3;
      const zoom = 1 + close * (wide ? 1.35 : 1.15);
      const fall = 2.5, since = t - fall;
      twist = -Math.PI * 1.6 * (1 - ease(t, 1.25, 2.6));
      angle = -.35 * (1 - ease(t, 0, .8));
      canvas.style.scale = zoom.toFixed(4);
      // on phones there is text under the bottle: the enlarged picture fades out where the bottle normally ends
      const end = focus + (100 - focus) / zoom;
      canvas.style.maskImage = wide || zoom < 1.01 ? '' : `linear-gradient(#000 ${(end - 9).toFixed(1)}%, transparent ${(end - 1).toFixed(1)}%)`;
      resize(); draw(REST + .07 * (1 - ease(t, 0, .7)) + .40 * close, ease(t, 2.2, 2.65), since * .85, ease(t, 3.75, 5.4));
    }
    /* The flavour-in-the-cap story told slowly, in three steps with instructions beside it (the "Meet Glowryt" panel):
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
    const wake = () => { fizzing = false; if (running && visible && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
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

    const ready = Promise.all([built, ...[models.labels[flavour], models.plate, models.facet].map(picture)]).then(([works, ...images]) => {
      if (!works) return; // the flat image stays
      prepare();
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
      get moving() { return !!frame && !fizzing; },
      face(value) { angle = value; resize(); draw(); },
      enter(wait = 0, from = 0) {
        wanted = true;
        if (!usable) { ready.then(() => { if (usable && wanted) this.enter(0, story ? .5 : from); }); return; } // still being built: the flat image has risen in its place
        began = performance.now() + wait - from * 1000; rest(); arriving = true; telling = !!(story || guide); kicks = NUDGES.filter(k => k[0] >= from); running = true; wake();
      },
      // turned by something else, such as the page scroll; the water swings a little with it
      turn(value) { move.swirl = clamp(move.swirl + (value - heading) * 6, -4, 4); heading = value; running = true; wake(); },
      still() { running = false; angle = twist = 0; rest(); resize(); draw(); },
      // for checking single moments
      moment(t) { running = false; clock = t; (guide ? explain : film)(t); },
      pose(state) { running = false; twist = 0; Object.assign(move, state); clock = 1; resize(); draw(); },
      stop() { running = wanted = false; }
    };
  };
})();
