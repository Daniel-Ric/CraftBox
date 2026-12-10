package scene

func (c *Catalog) icicleModel(props map[string]any) blockModel {
	const name = "minecraft:icicle"
	const baseGeometry = "minecraft:geometry.icicle_base"
	thickness, _ := props["dripstone_thickness"].(string)
	suffix := "tip"
	switch thickness {
	case "base", "middle", "tip_merge":
		suffix = thickness
	case "frustum", "frustrum":
		suffix = "frustrum" // The vanilla texture uses this spelling.
	}

	var model blockModel
	if _, hasGeometry := c.geometries[baseGeometry]; thickness == "base" && flag(props["attached_bit"]) && hasGeometry {
		definition := blockDefinition{Components: map[string]any{
			"minecraft:geometry": baseGeometry,
			"minecraft:material_instances": map[string]any{
				"top":   map[string]any{"texture": "icicle_top", "render_method": "alpha_test"},
				"side":  map[string]any{"texture": "icicle_side", "render_method": "alpha_test"},
				"cross": map[string]any{"texture": "icicle_base", "render_method": "alpha_test"},
			},
		}}
		model, _ = c.definitionModel(name, props, definition)
	} else {
		texture := c.materialTexture(map[string]any{"texture": "icicle_" + suffix}, 16, 16)
		model = blockModel{name: name, mode: "mask", quads: dripstoneQuads(texture)}
	}
	if !flag(props["hanging"]) {
		transformQuads(&model, rotationMatrix([3]float32{.5, .5, .5}, [3]float32{180, 0, 0}))
	}
	return model
}
