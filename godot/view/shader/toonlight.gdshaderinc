// Drei Helligkeitsstufen wie im Comic
void light() {
	float d = dot(NORMAL, LIGHT);
	float s = LIGHT_IS_DIRECTIONAL ? (d < -0.333 ? 0.47 : d < 0.333 ? 0.765 : 1.0) : clamp(d, 0.0, 1.0);
	SKYLIGHT;
	DIFFUSE_LIGHT += s * ATTENUATION * LIGHT_COLOR / PI;
}
