// Fahnen und Segel: eine Farbe, beidseitig, Fahnen wehen
shader_type spatial;
render_mode cull_disabled, ambient_light_disabled, specular_disabled;
#include "common.gdshaderinc"
varying vec3 from_sky;
uniform vec3 col = vec3(1.0);
uniform float wave = 0.0;
void vertex() { VERTEX.z += sin(VERTEX.x * 3.0 - TIME * 5.0) * 0.12 * VERTEX.x * wave; }
void fragment() {
	LIT(lin(col));
}
#include "toonlight.gdshaderinc"
