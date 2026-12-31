package worldstate

import (
	"testing"

	"github.com/df-mc/dragonfly/server/block"
	"github.com/df-mc/dragonfly/server/block/cube"
	"github.com/df-mc/dragonfly/server/world"
	"github.com/df-mc/dragonfly/server/world/chunk"
)

func TestMergeInventoryRequiresContainer(t *testing.T) {
	reg := world.DefaultBlockRegistry
	reg.Finalize()
	w := &World{ctx: t.Context(), memState: newWorldState(), BlockRegistry: reg, StoredChunks: map[world.ChunkPos]struct{}{}, onChunkUpdate: func(world.ChunkPos, *chunk.Chunk) {}}
	ch := &Chunk{Chunk: chunk.New(reg, cube.Range{0, 255})}
	w.memState.StoreChunk(world.ChunkPos{}, ch)
	ch.SetBlock(1, 1, 1, 0, reg.BlockRuntimeID(block.NewChest()))
	chest := cube.Pos{1, 1, 1}
	for _, pos := range []cube.Pos{{0, 1, 0}, {100, 1, 0}, chest} {
		saved, err := w.MergeBlockNBT(pos, map[string]any{"Items": []any{}})
		if err != nil || saved != (pos == chest) {
			t.Fatalf("%v: saved=%v err=%v", pos, saved, err)
		}
	}
	if len(ch.BlockEntities) != 1 || ch.BlockEntities[chest]["id"] != "Chest" {
		t.Fatalf("entities: %v", ch.BlockEntities)
	}
	if err := w.SetBlockNBT(chest, map[string]any{"id": "Chest", "CustomName": "test"}, false); err != nil {
		t.Fatal(err)
	}
	saved, err := w.MergeBlockNBT(chest, map[string]any{"Items": []any{}})
	if !saved || err != nil || ch.BlockEntities[chest]["CustomName"] != "test" || ch.BlockEntities[chest]["Items"] == nil {
		t.Fatalf("merge: %v %v", ch.BlockEntities, err)
	}
}
