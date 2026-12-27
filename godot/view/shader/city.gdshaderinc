// Die Stadt: Stein, Sand und Fels, darüber die Farbe aus einem Raster von 9x9 Messpunkten je Feld.
// UV: Lage im Feld. CUSTOM0: Feldnummer, Verzierung, Achse, Abdunklung in Ecken.
#include "common.gdshaderinc"
global uniform float fs_heat;
global uniform float fs_wet;
global uniform float fs_sea;
#ifdef HOLE
global uniform vec3 fs_player;
global uniform vec3 fs_up;
#endif
uniform sampler2DArray paint : filter_nearest, repeat_disable;
uniform sampler3D noise : filter_linear, repeat_enable;
uniform sampler2D cells : filter_linear_mipmap, repeat_enable;
uniform vec3 team[4];
uniform vec3 tint = vec3(1.0);
const int PER = 14;
varying vec3 from_sky;
varying float vao;
varying vec3 vw;
varying flat float vid;
varying flat float vdc;
varying flat float vax;

void vertex() {
	vid = CUSTOM0.x; vdc = CUSTOM0.y; vax = CUSTOM0.z; vao = CUSTOM0.w;
	vw = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
// Weiches Rauschen mit einem einzigen Zugriff; größer als eine Rasterweite gleich wie gerechnet
#ifdef PLAIN
float n3(vec3 q) { return 0.5 + 0.5 * sin(q.x * 2.1 + 1.3 * sin(q.z * 1.7)) * sin(q.y * 1.9 + q.z * 1.3); }
#else
float n3(vec3 q) { vec3 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return texture(noise, (i + f + 0.5) / 32.0).r; }
#endif
float seam(vec2 g) { return texture(cells, g / 16.0).r * 0.25; } // Abstand zur nächsten Fuge

void fragment() {
#ifdef HOLE
	{ // dahinter sieht man die Innenwände
		vec3 ab = fs_player - CAMERA_POSITION_WORLD, aw = vw - CAMERA_POSITION_WORLD; float tt = dot(aw, ab) / dot(ab, ab);
		if (!FRONT_FACING && tt < 1.02) discard;
		if (tt < 0.93 && dot(vw - fs_player, fs_up) > -0.2) {
			float b = fract(sin(dot(floor(FRAGCOORD.xy / 2.0), vec2(41.3, 289.1))) * 4375.5);
			if (length(aw - ab * tt) < 0.35 + min(1.0, (1.0 - tt) * 3.0) * 0.75 + b * 0.22) discard;
		}
	}
#endif
	vec2 vp = UV, wq = abs(vax) < 1.5 ? vw.xz : vax < 2.5 ? vw.zy : vw.xy;
	bool floor_up = vax > 0.5 && vax < 1.5;
	vec3 col = mix(vec3(0.93, 0.955, 1.0), vec3(1.0), n3(vw * 1.7) * 0.6 + 0.4);
#ifndef PLAIN
	if (floor_up) // Steinplatten
		col = mix(col, vec3(0.80, 0.86, 0.94), (1.0 - smoothstep(0.03, 0.07, seam(wq * 1.15))) * 0.55 * min(1.0, min(min(vp.x, 1.0 - vp.x), min(vp.y, 1.0 - vp.y)) * 9.0 + 0.35));
#endif
	// unter der Stadt: sandiger Boden, feuchter Fels, Flutmarke
	if (vw.y < 5.1) {
		float lo = 1.0 - smoothstep(5.02, 5.1, vw.y);
		vec3 low = floor_up ? mix(vec3(1.0, 0.89, 0.66), vec3(0.93, 0.79, 0.54), n3(vw * 9.0) * 0.6 + 0.4 * smoothstep(0.45, 0.6, n3(vw * vec3(0.8, 1.0, 2.6)))) : mix(vec3(0.74, 0.85, 0.93), vec3(0.60, 0.74, 0.86), n3(vw * vec3(1.3, 2.6, 1.3)));
		if (!floor_up) low = mix(low, vec3(0.45, 0.66, 0.62), (1.0 - smoothstep(1.2, 2.4, vw.y + n3(vw * 3.0) * 1.2)) * 0.6);
		col = mix(col, low, lo);
	}
	if (vax > 1.5 && abs(vw.y - 5.2) < 0.2) col = mix(col, vec3(0.42, 0.66, 0.68), (1.0 - smoothstep(0.04, 0.1, abs(vw.y - 5.2 + 0.08 * n3(vw * 2.0)))) * 0.6);
	// Fenster und Türen
	float ink = 0.0, cut = 0.0;
	if (vdc > 0.5) {
		vec2 q; q.y = vw.y - floor(vw.y) - 0.5; q.x = (vax < 2.5 ? fract(vw.z + 0.5) : fract(vw.x + 0.5)) - 0.5;
		float bx = vdc < 1.5 ? max(abs(q.x) - 0.24, abs(q.y) - 0.28) : min(max(abs(q.x) - 0.3, max(q.y - 0.2, -0.6 - q.y)), max(length(q - vec2(0.0, 0.2)) - 0.3, -0.6 - q.y));
		cut = 1.0 - smoothstep(-0.01, 0.02, bx); float fr = 1.0 - smoothstep(0.02, 0.045, abs(bx));
		if (vdc < 1.5) fr = max(fr, (1.0 - smoothstep(0.015, 0.03, min(abs(q.x), abs(q.y - 0.04)))) * cut);
		col = mix(col, vec3(0.70, 0.78, 0.90), cut); ink = fr * 0.9;
	}
	col = mix(col, vec3(0.60, 0.68, 0.82), ink * 0.75) * tint;
	// Farbe: vier Messpunkte mischen; so entsteht eine weiche Kante genau entlang der Spur
	vec2 tp = clamp(vp, 0.0, 0.9999) * 8.0, ti = floor(tp), tf = tp - ti;
	int id = int(vid + 0.5), layer = id / (PER * PER), slot = id % (PER * PER);
	ivec2 org = ivec2(slot % PER, slot / PER) * 9 + ivec2(ti);
	vec4 cv = vec4(0.0), lv = vec4(0.0);
	for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
		vec4 s = texelFetch(paint, ivec3(org + ivec2(i, j), layer), 0); int t = int(s.r * 255.0 + 0.5) - 1; if (t < 0) continue;
		float w = (i == 0 ? 1.0 - tf.x : tf.x) * (j == 0 ? 1.0 - tf.y : tf.y) * s.g; cv[t] += w; lv[t] += w * s.b * 255.0;
	}
	int bt = 0; for (int i = 1; i < 4; i++) if (cv[i] > cv[bt]) bt = i;
	float ca = cv[bt], aa = max(fwidth(ca) + 1.6 * length(fwidth(vw)), 0.02); // Ableitungen vor der Verzweigung, das Rauschen nur auf Farbe
	if (ca > 0.2) {
		float sd = ca - 0.5 + (n3(vw * 5.0) - 0.5) * 0.34 + (n3(vw * 13.0) - 0.5) * 0.12;
		float lev = lv[bt] / ca, a = smoothstep(-aa, aa, sd); vec3 pc = team[bt], dark = pc * pc * 0.55 + pc * 0.38;
		float L2 = smoothstep(1.3, 1.7, lev), L3 = smoothstep(2.3, 2.7, lev);
		// dünn: wässrige Lasur, der Stein scheint durch
		vec3 thin = mix(col, pc, 0.34 + 0.2 * smoothstep(0.35, 0.65, n3(vw * 2.6 + 4.0))); thin = mix(thin, pc, (1.0 - smoothstep(0.03, 0.2, sd)) * 0.55);
		// mittel: satte, glatte Farbe. dick: deutlich dunklerer Ton mit noch dunklerem Rand und ruhigen, weichen Wülsten, ohne helle Stellen
		vec3 deep = pc * pc * 0.42 + pc * 0.13, fat = deep * mix(0.86, 1.06, smoothstep(0.35, 0.65, n3(vw * 3.2 + 20.0)));
		vec3 k = mix(thin, mix(pc, fat, L3), L2);
		float rim = 1.0 - smoothstep(0.06, mix(0.16, 0.3, L3), sd); k = mix(k, mix(pc * 0.8, deep * 0.6, L3), rim * L2 * mix(0.6, 0.9, L3));
#ifndef PLAIN
		float gl = smoothstep(0.66, 0.7, n3(vw * vec3(3.4, 4.6, 3.4) + 11.0)) * smoothstep(0.25, 0.42, sd) * 0.2 * L2 * (1.0 - L3); k = mix(k, vec3(1.0), gl * (1.0 - fs_heat));
#endif
		if (fs_heat > 0.01) { float cr = 1.0 - smoothstep(0.03, 0.09, seam(wq * 2.6)); k = mix(k, mix(k * 0.88 + 0.08, dark * 0.7, cr), fs_heat); } // rissig getrocknet
		k = mix(k, k * 0.7, max(ink * 0.6, cut * 0.25)); col = mix(col, k, a);
	}
	col = mix(col, col * vec3(0.72, 0.80, 0.92), fs_wet * 0.7);
	col = mix(col, col * vec3(0.30, 0.62, 0.78), (1.0 - smoothstep(fs_sea - 0.12, fs_sea, vw.y)) * 0.75);
#ifdef HOLE
	if (!FRONT_FACING) col = vec3(0.60, 0.68, 0.82);
#endif
	LIT(col * vao);
}
void light() { SKYLIGHT; DIFFUSE_LIGHT += clamp(dot(NORMAL, LIGHT), 0.0, 1.0) * ATTENUATION * LIGHT_COLOR / PI; }
