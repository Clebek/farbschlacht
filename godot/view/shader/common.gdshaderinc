// Gemeinsames Licht: Sonne plus Himmelslicht von oben und unten
global uniform vec3 fs_sky;
global uniform vec3 fs_ground;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 hemi(vec3 view_normal, mat4 inv_view) { return mix(fs_ground, fs_sky, (inv_view * vec4(view_normal, 0.0)).y * 0.5 + 0.5); }

// Ohne Vulkan (Compatibility) erwartet Godot Farben schon in sRGB und zählt Sonne und Himmelslicht erst nach dem Umwandeln
// zusammen, das wird zu hell. Dort rechnet deshalb light() das Himmelslicht gleich mit. Beide Wege ergeben dasselbe Bild.
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
#define SHOW(c) ALBEDO = OUTPUT_IS_SRGB ? srgb(c) : (c)
#define LIT(c) SHOW(c); from_sky = hemi(NORMAL, INV_VIEW_MATRIX); EMISSION = OUTPUT_IS_SRGB ? vec3(0.0) : ALBEDO * from_sky
#define SKYLIGHT if (OUTPUT_IS_SRGB && LIGHT_IS_DIRECTIONAL) DIFFUSE_LIGHT += from_sky
