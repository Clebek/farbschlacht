// Figuren: Farbe steckt in den Punkten
shader_type spatial;
render_mode ambient_light_disabled, specular_disabled;
#include "common.gdshaderinc"
void fragment() {
	ALBEDO = lin(COLOR.rgb);
	EMISSION = ALBEDO * hemi(NORMAL, INV_VIEW_MATRIX);
}
#include "toonlight.gdshaderinc"
