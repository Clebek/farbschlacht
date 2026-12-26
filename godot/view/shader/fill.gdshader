// Ziele, die sich von unten nach oben mit bis zu vier Farben füllen
shader_type spatial;
render_mode cull_disabled, ambient_light_disabled, specular_disabled;
#include "common.gdshaderinc"
uniform vec3 band[5];
uniform vec4 level = vec4(-1.0);
uniform vec2 range = vec2(0.0, 1.0);
varying vec3 vw;
void vertex() { vw = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float y = (vw.y - range.x) / (range.y - range.x) + 0.022 * sin(vw.x * 5.0 + TIME * 3.0) * sin(vw.z * 5.0 - TIME * 2.0);
	vec3 c = y < level.x ? band[0] : y < level.y ? band[1] : y < level.z ? band[2] : y < level.w ? band[3] : band[4];
	float l = min(min(abs(y - level.x), abs(y - level.y)), min(abs(y - level.z), abs(y - level.w)));
	c = lin(c);
	if (level.w > 0.02 && l < 0.012) c = mix(c, vec3(1.0), 0.6);
	ALBEDO = c;
	EMISSION = c * hemi(NORMAL, INV_VIEW_MATRIX);
}
#include "toonlight.gdshaderinc"
