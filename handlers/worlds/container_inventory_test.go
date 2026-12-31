package worlds

import (
	"testing"
	"time"

	"github.com/Daniel-Ric/CraftBox/handlers/worlds/worldstate"
	"github.com/sandertv/gophertunnel/minecraft/protocol"
	"github.com/sandertv/gophertunnel/minecraft/protocol/packet"
)

func TestContainerPacketOrder(t *testing.T) {
	w := &worldsHandler{worldState: &worldstate.World{}}
	w.serverState.openItemContainers = make(map[byte]*itemContainer)
	send := func(pk packet.Packet) {
		t.Helper()
		if _, err := w.packetHandlerIngame(pk, false, time.Time{}); err != nil {
			t.Fatal(err)
		}
	}
	send(&packet.InventorySlot{Slot: ^uint32(0)})
	send(&packet.ContainerOpen{WindowID: 5})
	send(&packet.InventorySlot{WindowID: 5})
	send(&packet.ContainerClose{WindowID: 5})
	if len(w.serverState.openItemContainers) != 0 {
		t.Fatal("empty menu retained")
	}
	send(&packet.ContainerOpen{WindowID: 5, ContainerEntityUniqueID: 12})
	contents := &packet.InventoryContent{WindowID: 5, Content: make([]protocol.ItemInstance, 1)}
	send(contents)
	send(&packet.InventorySlot{WindowID: 5, Slot: 1})
	send(&packet.InventorySlot{WindowID: 5, NewItem: protocol.ItemInstance{StackNetworkID: 7}})
	send(&packet.InventorySlot{WindowID: 261})
	if contents.Content[0].StackNetworkID != 7 {
		t.Fatal("wrong item after slot updates")
	}
	send(&packet.ContainerClose{WindowID: 5})
	if len(w.serverState.openItemContainers) != 0 {
		t.Fatal("entity menu retained")
	}
}

func TestCurrentWorldUnlocksAfterPanic(t *testing.T) {
	w := &worldsHandler{worldState: &worldstate.World{}}
	defer func() {
		if recover() == nil || !w.worldStateMu.TryLock() {
			t.Fatal("world lock not released")
		}
		w.worldStateMu.Unlock()
	}()
	w.currentWorld(func(*worldstate.World) { panic("test") })
}
