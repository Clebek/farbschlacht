shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled, shadows_disabled;
#include "common.gdshaderinc"
global uniform float fs_storm;
global uniform float fs_glow;
varying vec3 vp;
float h(vec2 q) { return fract(sin(dot(q, vec2(41.3, 289.1))) * 4375.5); }
float n(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void vertex() { vp = VERTEX; }
void fragment() {
	vec3 p = normalize(vp); float y = p.y;
	vec3 c = mix(vec3(0.78, 0.94, 0.98), vec3(0.17, 0.56, 0.91), smoothstep(-0.02, 0.65, y));
	vec2 q = p.xz / (abs(y) + 0.18) * 1.6; float k = n(q) * 0.6 + n(q * 2.1) * 0.4;
	float cl = smoothstep(0.6 - 0.25 * fs_storm, 0.66 - 0.2 * fs_storm, k) * smoothstep(0.03, 0.2, y);
	c = mix(c, mix(vec3(1.0), vec3(0.55, 0.6, 0.7), fs_storm), cl);
	c = mix(c, vec3(0.42, 0.49, 0.6), fs_storm * 0.7);
	c = mix(c, mix(vec3(1.0, 0.86, 0.55), vec3(1.0, 0.66, 0.30), smoothstep(0.0, 0.8, y)), fs_glow * 0.62);
	float su = dot(p, normalize(vec3(26.0, 44.0, 18.0)));
	c = mix(c, vec3(1.0, 0.97, 0.8), smoothstep(0.985 - 0.03 * fs_glow, 0.99 - 0.028 * fs_glow, su));
	ALBEDO = lin(c);
}
