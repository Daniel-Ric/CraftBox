package pcap2

import (
	"slices"
	"testing"

	"github.com/Daniel-Ric/CraftBox/utils/proxy/resourcepacks"
	"github.com/sandertv/gophertunnel/minecraft/protocol"
	"github.com/sandertv/gophertunnel/minecraft/protocol/packet"
)

func TestLoginTransfersVoxelShapes(t *testing.T) {
	t.Run("pack handshake expects the voxel shapes packet", func(t *testing.T) {
		replay := &ReplayConnector{}
		handler := resourcepacks.NewResourcePackHandler(t.Context(), nil)
		handler.SetServer(replay)
		if err := handler.OnResourcePackStack(&packet.ResourcePackStack{}); err != nil {
			t.Fatal(err)
		}
		expected := replay.expectedIDs.Load().([]uint32)
		if !slices.Contains(expected, packet.IDVoxelShapes) {
			t.Fatalf("server packets expected after the resource-pack stack = %v, missing voxel shapes", expected)
		}
	})

	t.Run("replay game data keeps shapes sent before StartGame", func(t *testing.T) {
		replay := &ReplayConnector{}
		name := protocol.VoxelShapeNameEntry{Name: "minecraft:test_shape", ID: 0}
		pk := &packet.VoxelShapes{
			Shapes:           []protocol.VoxelShape{{}},
			NameMap:          []protocol.VoxelShapeNameEntry{name},
			CustomShapeCount: 1,
		}
		_, handled, err := replay.handleLoginSequence(pk)
		if err != nil {
			t.Fatal(err)
		}
		join := protocol.ServerJoinInformation{ManagedChatJoinInfo: protocol.Option(protocol.ManagedChatJoinInfo{Enabled: true})}
		if _, _, err = replay.handleLoginSequence(&packet.StartGame{WorldName: "Replay", LevelID: "level", ServerJoinInformation: protocol.Option(join)}); err != nil {
			t.Fatal(err)
		}
		data := replay.GameData()
		info, present := data.ServerJoinInformation.Value()
		chat, set := info.ManagedChatJoinInfo.Value()
		if data.LevelID != "level" || !present || !set || !chat.Enabled {
			t.Fatal("lost start game metadata")
		}
		got := data.VoxelShapes
		if !handled || len(got.Shapes) != 1 || got.CustomShapeCount != 1 || !slices.Equal(got.NameMap, pk.NameMap) {
			t.Fatalf("voxel packet handled=%v, replay shapes=%+v", handled, got)
		}
	})
}
