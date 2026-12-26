// Durchscheinend: Ringe und Lichtkegel
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, blend_mix;
#include "common.gdshaderinc"
uniform vec4 tint = vec4(1.0);
void fragment() { ALBEDO = lin(tint.rgb); ALPHA = tint.a; }
