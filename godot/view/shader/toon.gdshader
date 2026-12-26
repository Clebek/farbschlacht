// Figuren: Farbe steckt in den Punkten
shader_type spatial;
render_mode ambient_light_disabled, specular_disabled;
#include "common.gdshaderinc"
varying vec3 from_sky;
void fragment() {
	LIT(lin(COLOR.rgb));
}
#include "toonlight.gdshaderinc"
