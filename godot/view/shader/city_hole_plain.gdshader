// Nur für Häuserblöcke zwischen Kamera und Schnecke: mit Loch in den Mauern, die die Sicht verdecken
shader_type spatial;
render_mode cull_disabled, ambient_light_disabled, specular_disabled;
#define HOLE
#define PLAIN
#include "city.gdshaderinc"
