// Ohne Licht: Augen, Lächeln, Perle, Lampe
shader_type spatial;
render_mode unshaded;
#include "common.gdshaderinc"
uniform vec3 tint = vec3(1.0);
void fragment() { ALBEDO = lin(COLOR.rgb * tint); }
