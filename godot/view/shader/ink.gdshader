// Umriss: dieselbe Form, etwas nach außen geschoben (steckt schon in den Punkten) und nur von hinten sichtbar
shader_type spatial;
render_mode unshaded, cull_front;
#include "common.gdshaderinc"
void fragment() { SHOW(vec3(0.0176, 0.0296, 0.0782)); }
