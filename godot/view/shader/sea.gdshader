shader_type spatial;
render_mode unshaded, fog_disabled, shadows_disabled;
#include "common.gdshaderinc"
global uniform float fs_storm;
uniform float mid = 37.0;
uniform sampler2D coast : filter_linear, repeat_disable; // Abstand zur Küste. Rot: bei Ebbe, Grün: bei Flut
uniform float flood = 0.0;
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float t = TIME; vec2 q = w.xz - mid; float r = length(q), e; vec2 k = texture(coast, (q + 64.5) / 128.0).rg * 31.875; e = mix(k.x, k.y, flood) - 0.5;
	vec3 c = mix(vec3(0.24, 0.83, 0.83), vec3(0.03, 0.42, 0.72), smoothstep(-1.0, 16.0, e));
	float wv = sin(w.x * 0.9 + sin(w.z * 0.6 + t) * 1.6 + t * 0.8) * sin(w.z * 1.1 + sin(w.x * 0.5 - t * 0.7) * 1.5);
	c = mix(c, vec3(0.75, 0.97, 0.98), smoothstep(0.9, 0.97, wv) * 0.7 * (1.0 - smoothstep(50.0, 110.0, r)));
	float f = e + 0.35 * sin((w.x + w.z) * 1.1 + t) + 0.25 * sin((w.x - w.z) * 1.7 - t * 1.3);
	c = mix(c, vec3(1.0), (1.0 - smoothstep(0.75, 0.95, abs(f - 0.6 - 0.35 * sin(t * 0.9)))) * 0.85);
	c = mix(c, vec3(0.75, 0.93, 0.97), smoothstep(70.0, 185.0, r));
	c = mix(c, c * vec3(0.55, 0.62, 0.7), fs_storm);
	SHOW(lin(c));
}
