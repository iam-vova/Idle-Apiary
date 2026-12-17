// Продолжение шейдера декораций HoneyFestival-Live с его картой теней и тональной кривой.
// world.y — высота, p — координаты на земле. Размеры и начало текстуры из festival_build.py.
uniform sampler2D meadow;
uniform vec2 boy, gran;
uniform float evening;

float spot(vec2 p, vec2 center, float falloff) {
  vec2 d = p - center;
  return exp2(-dot(d, d) * falloff);
}

float contact(vec2 p) {
  float actors = spot(p, boy, 12.) + spot(p, gran, 10.)
               + spot(p, vec2(-.06,.91), 9.) + spot(p, vec2(-1.30,1.04), 6.);
  float set = spot(p, vec2(-3.81,-.64), .66) + spot(p, vec2(1.67,-4.84), .39)
            + spot(p, vec2(-.03,2.4), 1.07) + spot(p, vec2(-5.46,.55), 2.4)
            + spot(p, vec2(5.64,-.03), 1.78);
  float seats = spot(p, vec2(-1.62,2.98), 8.) + spot(p, vec2(-.75,3.67), 8.)
              + spot(p, vec2(1.30,3.24), 8.) + spot(p, vec2(1.71,2.07), 8.);
  return max(.19, 1. - .52 * actors - .68 * set - .57 * seats);
}

// Тёплые пятна от фонарей у входа, прилавка и пяти пролётов гирлянды.
float lanterns(vec2 p) {
  float glow = spot(p, vec2(-2.44,7.55), .87) + spot(p, vec2(.78,8.24), .87)
             + spot(p, vec2(-5.11,4.1), .8) + spot(p, vec2(5.72,5.89), .8)
             + spot(p, vec2(-4.19,.63), .65) + spot(p, vec2(-2.1,-.95), .6);
  float bulbs = spot(p, vec2(-6.13,-2.26), .36) + spot(p, vec2(-4.01,-4.78), .36)
              + spot(p, vec2(-.94,-6.57), .36) + spot(p, vec2(2.43,-6.31), .34)
              + spot(p, vec2(5.41,-3.85), .36);
  return .7 * glow + 1.18 * bulbs + .44 * spot(p, vec2(.5,-1.), .068);
}

void main() {
  vec2 p = world.xz;
  float d = length(vec2(p.x / .9, p.y - .6));
  float forest = smoothstep(6.2, 13., d);
  float sun = shadows(shadow);
  vec3 n = normalize(normal);
  float key = max(0., dot(n, L));
  float dusk = smoothstep(0., 1., evening);
  vec3 ambient = mix(vec3(.36,.31,.31), vec3(.15,.14,.21), dusk);
  vec3 beam = mix(vec3(.86,.48,.25), vec3(.16,.083,.04), dusk);
  // Травинки и цветы просвечивают, поэтому освещаем их с обеих сторон.
  if (kind >= 9) {
    key = .48 + .52 * abs(dot(n, L));
    sun = .36 + .64 * sun;
    n.y = .75;
  }
  vec3 light = ambient * (.68 + .32*n.y) + beam * (sun * key);
  light *= 1. - .46 * forest;
  if (kind == 5 || kind >= 8) {
    light += dusk * vec3(1.08,.59,.23) * lanterns(p);
  }
  if (kind == 5) {
    vec2 uv = (p + vec2(17.)) / vec2(34.,35.);
    vec3 base = texture(meadow, uv).rgb * color;
    light *= contact(p);
    frag = vec4(encode(base * light), 1.);
  } else {
    // Листья пропускают немного тёплого света. У основания кустов и травы темнее.
    if (kind == 7 || kind == 8) {
      light += vec3(.16,.108,.042) * max(0., dot(n, normalize(vec3(-.45,.64,-.62))));
    }
    if (kind < 9) light *= mix(.6, 1., smoothstep(.0, .56, world.y));
    frag = vec4(encode(color * light), 1.);
  }
}
