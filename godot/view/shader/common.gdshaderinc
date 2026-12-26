// Gemeinsames Licht: Sonne plus Himmelslicht von oben und unten
global uniform vec3 fs_sky;
global uniform vec3 fs_ground;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 hemi(vec3 view_normal, mat4 inv_view) { return mix(fs_ground, fs_sky, (inv_view * vec4(view_normal, 0.0)).y * 0.5 + 0.5); }
