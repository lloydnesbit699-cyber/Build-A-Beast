// Build-A-Beast Godot exporter (stage 1: scene contract)
// Input: scene JSON {version, items:[{kind,name,transform,asset}]}
// Output: Godot-ready bundle plan {glb, sceneJson, textures[]}
// Mobility/life are added in Godot (scripts, animation), not in the editor.
window.BAB_GODOT_EXPORT = { version: 1, formats: ['glb','scene-json'] };
