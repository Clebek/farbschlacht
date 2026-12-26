// Regen: Tropfen fallen in der Grafikkarte, der Knoten folgt nur der Kamera
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;
#include "common.gdshaderinc"
void vertex() {
	vec3 p = VERTEX; p.y = mod(p.y - 26.0 * TIME, 24.0) - 8.0;
	vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), (INV_VIEW_MATRIX * vec4(0.0, 0.0, -1.0, 0.0)).xyz + vec3(0.001, 0.0, 0.0)));
	VERTEX = p + vec3(0.05, 0.75, 0.0) * UV.y + right * (UV.x * 0.012);
}
void fragment() { SHOW(vec3(0.70, 0.88, 1.0)); ALPHA = 0.6; }
