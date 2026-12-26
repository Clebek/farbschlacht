# Schreibt die Lizenztexte der Godot Engine in die Datei, die nach -- angegeben ist
extends SceneTree
func _init():
	var t = "Farbschlacht nutzt die Godot Engine (https://godotengine.org/license):\n\n" + Engine.get_license_text() + "\n\nBausteine der Godot Engine:\n"
	for c in Engine.get_copyright_info():
		t += "\n- " + c.name + "\n"
		for p in c.parts: t += "    (c) " + ", ".join(p.copyright) + " | Lizenz: " + p.license + "\n"
	for k in Engine.get_license_info(): t += "\n=== " + k + "\n" + Engine.get_license_info()[k] + "\n"
	var f = FileAccess.open(OS.get_cmdline_user_args()[0], FileAccess.WRITE); f.store_string(t); f.close(); quit()
