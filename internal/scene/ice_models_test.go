package scene

import (
	"testing"

	"github.com/Daniel-Ric/CraftBox/assets"
	"github.com/df-mc/dragonfly/server/world"
)

type iceModelState struct {
	world.BlockRegistry
	name  string
	props map[string]any
}

func (s iceModelState) RuntimeIDToState(uint32) (string, map[string]any, bool) {
	return s.name, s.props, true
}

func TestDeepFreezeModelsUseBundledTextures(t *testing.T) {
	source, err := assets.Vanilla()
	if err != nil {
		t.Fatal(err)
	}
	catalog, err := LoadCatalogFS(source)
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		label, block string
		state        map[string]any
		quads        int
	}{
		{"wall crystal", "ice_crystal", map[string]any{"minecraft:block_face": "east"}, 2},
		{"icicle tip", "icicle", map[string]any{"hanging": true, "dripstone_thickness": "tip"}, 2},
		{"attached icicle base", "icicle", map[string]any{"hanging": true, "attached_bit": true, "dripstone_thickness": "base"}, 14},
	}
	for _, tc := range cases {
		t.Run(tc.label, func(t *testing.T) {
			store := Store{registry: iceModelState{name: "minecraft:" + tc.block, props: tc.state}, catalog: catalog}
			model := store.model(1)
			if model.full || len(model.quads) != tc.quads {
				t.Fatalf("got %d textured faces and full=%v, want %d faces", len(model.quads), model.full, tc.quads)
			}
			for _, quad := range model.quads {
				if quad.texture.missing || quad.mode != "mask" {
					t.Fatalf("unexpected texture or render mode on %s: %v, %s", tc.block, quad.texture.missing, quad.mode)
				}
			}
		})
	}
}
