package worlds

import (
	"archive/zip"
	"context"
	"fmt"
	"image/png"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Daniel-Ric/CraftBox/handlers/worlds/entity"
	"github.com/Daniel-Ric/CraftBox/handlers/worlds/scripting"
	"github.com/Daniel-Ric/CraftBox/handlers/worlds/uirecord"
	"github.com/Daniel-Ric/CraftBox/handlers/worlds/worldstate"
	"github.com/Daniel-Ric/CraftBox/locale"
	"github.com/Daniel-Ric/CraftBox/ui/messages"
	"github.com/Daniel-Ric/CraftBox/utils"
	"github.com/Daniel-Ric/CraftBox/utils/behaviourpack"
	"github.com/Daniel-Ric/CraftBox/utils/proxy"
	"github.com/Daniel-Ric/CraftBox/utils/resourcepack"
	"github.com/google/uuid"

	"github.com/df-mc/dragonfly/server/world"
	_ "github.com/df-mc/dragonfly/server/world/biome"
	"github.com/sandertv/gophertunnel/minecraft"
	"github.com/sandertv/gophertunnel/minecraft/protocol"
	"github.com/sandertv/gophertunnel/minecraft/protocol/packet"
	"github.com/sirupsen/logrus"
)

type WorldSettings struct {
	Generator          worldstate.Generator
	RecordUI           bool
	MergeDimensions    bool
	VoidGen            bool
	SaveImage          bool
	SaveEntities       bool
	SaveCustomEntities bool
	SaveInventories    bool
	ExcludedMobs       []string
	ChunkRadius        int32
	Script             string
	Players            bool
	MapArt             bool
	BlockUpdates       bool
	EntityCulling      bool
}

type serverState struct {
	captureRules                   map[string]protocol.GameRule
	captureMode, captureDifficulty *int32
	captureCommands                *bool
	rainLevel, lightningLevel      float32
	serverName                     string
	useHashedRids                  bool
	haveStartGame                  bool
	worldCounter                   int
	worldName                      string
	realChunkRadius                int32

	biomes *world.BiomeRegistry
	blocks world.BlockRegistry

	behaviorPack *behaviourpack.Pack
	resourcePack *resourcepack.Pack

	customBlocks         []protocol.BlockEntry
	openItemContainers   map[byte]*itemContainer
	playerInventory      []protocol.ItemInstance
	itemNames            map[int32]string
	dimensions           map[int]protocol.DimensionDefinition
	playerSkins          map[uuid.UUID]*protocol.Skin
	playerUniqueIDs      map[uuid.UUID]int64
	playerXUIDs          map[uuid.UUID]string
	playerSaveOverrides  map[uuid.UUID]bool
	isHive               bool
	mapsMu               sync.Mutex
	knownMaps            map[int64]*worldstate.Map
	requestedMaps        map[int64]time.Time
	entityProperties     map[string][]entity.EntityPropertyDef
	playerPropertyValues map[string]any

	entityRenderDistances []float32
}

func (s *serverState) getEntityRenderDistance() float32 {
	var entityRenderDistance float32 = 0
	if len(s.entityRenderDistances) > 4 {
		var sum float32
		for _, dist := range s.entityRenderDistances {
			sum += dist
		}
		entityRenderDistance = sum / float32(len(s.entityRenderDistances))
	}
	return entityRenderDistance
}

type worldsHandler struct {
	wg      sync.WaitGroup
	ctx     context.Context
	session *proxy.Session
	mapUI   *MapUI
	log     *logrus.Entry

	scripting      *scripting.VM
	uiRecorder     *uirecord.Recorder
	dimensionMerge *dimensionMerge

	worldStateMu      sync.Mutex
	menuWorldMu       sync.Mutex
	captureSettingsMu sync.Mutex
	worldState        *worldstate.World

	serverState               serverState
	settings                  WorldSettings
	commandEntityTypes        map[string]struct{}
	commandCompletionMu       sync.Mutex
	commandCompletionPrefix   string
	commandMetadataReady      bool
	commandStarted            time.Time
	commandRegionSelection    commandRegionSelection
	menuResume                func()
	menuResumeWorld           string
	commandStructureSelection structureCommandSelection
	regions                   []messages.WorldRegion
}

type itemContainer struct {
	OpenPacket *packet.ContainerOpen
	Content    *packet.InventoryContent
}

func NewWorldsHandler(ctx context.Context, settings WorldSettings) func() *proxy.Handler {
	settings.ExcludedMobs = slices.DeleteFunc(settings.ExcludedMobs, func(mob string) bool {
		return mob == ""
	})

	merge := &dimensionMerge{taken: map[string]bool{}}
	return func() *proxy.Handler {
		w := &worldsHandler{
			ctx:            ctx,
			log:            logrus.WithField("part", "WorldsHandler"),
			settings:       settings,
			dimensionMerge: merge,
		}

		return &proxy.Handler{
			PickBlock: w.pickBlock,
			Name:      "Worlds",

			SessionStart: w.onSessionStart,

			GameDataModifier: func(s *proxy.Session, gd *minecraft.GameData) {
				gd.ClientSideGeneration = false
			},

			OnConnect: w.onConnect,

			PacketCallback: w.packetHandler,
			OnSessionEnd: func(s *proxy.Session, wg *sync.WaitGroup) {
				wg.Add(1)
				go func() {
					defer wg.Done()
					w.SaveAndReset(true, nil)
					w.wg.Wait()
				}()
			},

			OnPlayerMove: func(s *proxy.Session) {
				playerPos := s.Player.Position
				w.currentWorld(func(world *worldstate.World) {
					world.NotePlayerPosition(playerPos)
					world.PlayerMove(playerPos, w.serverState.getEntityRenderDistance(), 0)
				})
			},
		}
	}
}

func (w *worldsHandler) onSessionStart(session *proxy.Session, serverName string) error {
	w.session = session
	w.serverState = serverState{
		serverName:           serverName,
		worldCounter:         0,
		openItemContainers:   make(map[byte]*itemContainer),
		dimensions:           make(map[int]protocol.DimensionDefinition),
		playerSkins:          make(map[uuid.UUID]*protocol.Skin),
		playerUniqueIDs:      make(map[uuid.UUID]int64),
		playerXUIDs:          make(map[uuid.UUID]string),
		playerSaveOverrides:  make(map[uuid.UUID]bool),
		knownMaps:            make(map[int64]*worldstate.Map),
		requestedMaps:        make(map[int64]time.Time),
		biomes:               world.DefaultBiomes.Clone(),
		entityProperties:     make(map[string][]entity.EntityPropertyDef),
		behaviorPack:         behaviourpack.New(serverName),
		resourcePack:         resourcepack.New(),
		playerPropertyValues: make(map[string]any),
	}

	w.mapUI = NewMapUI(w)
	if w.settings.RecordUI {
		w.uiRecorder = uirecord.New(w.entityInfo)
	}

	w.scripting = nil
	if w.settings.Script != "" {
		w.scripting = scripting.New()
		w.scripting.GetWorld = func() *worldstate.World {
			return w.worldState
		}
		w.scripting.DisplayChatMessage = func(msg string) {
			w.session.SendMessage(msg)
		}
		w.scripting.SetIngameMap = func(enabled bool) {
			w.mapUI.SetEnabled(enabled)
		}
		err := w.scripting.Load(w.settings.Script)
		if err != nil {
			return err
		}
	}

	w.registerCommands(session)

	worldState, err := worldstate.New(w.ctx, w.serverState.dimensions, w.mapUI.SetChunk)
	if err != nil {
		return err
	}
	worldState.VoidGen = w.settings.VoidGen
	worldState.Generator = w.settings.Generator
	w.worldState = worldState
	return nil
}

func (w *worldsHandler) onConnect(_ *proxy.Session) bool {
	messages.SendEvent(&messages.EventSetUIState{
		State: messages.UIStateMain,
	})
	messages.SendEvent(&messages.EventSetValue{
		Name:  "worldName",
		Value: w.worldState.Name,
	})

	if w.settings.ChunkRadius > 0 {
		w.session.ClientWritePacket(&packet.ChunkRadiusUpdated{
			ChunkRadius: w.settings.ChunkRadius,
		})

		w.session.Server.WritePacket(&packet.RequestChunkRadius{
			ChunkRadius:    w.settings.ChunkRadius,
			MaxChunkRadius: uint8(min(w.settings.ChunkRadius, 255)),
		})
	}

	mapItemID, _ := world.ItemRidByName("minecraft:filled_map")
	mapItem.Stack.ItemType.NetworkID = mapItemID

	w.session.SendMessage(locale.Loc("use_setname", nil))
	w.mapUI.Start(w.ctx)
	return false
}

func (w *worldsHandler) currentWorld(fn func(world *worldstate.World)) {
	w.worldStateMu.Lock()
	defer w.worldStateMu.Unlock()
	if w.worldState != nil && !messages.WorldDeleted(w.worldState.ID) {
		fn(w.worldState)
	}
}

func (w *worldsHandler) setVoidGen(val bool) bool {
	changed := false
	w.currentWorld(func(world *worldstate.World) {
		world.VoidGen = val
		if val {
			world.Generator = worldstate.GeneratorVoid
		} else {
			world.Generator = worldstate.GeneratorFlat
		}
		w.settings.Generator = world.Generator
		w.settings.VoidGen = val
		changed = true
	})
	if !changed {
		return w.commandError("No active world capture.", "/cb status")
	}
	var s = locale.Loc("void_generator_false", nil)
	if val {
		s = locale.Loc("void_generator_true", nil)
	}
	w.session.SendMessage(s)

	var voidGen = "false"
	if val {
		voidGen = "true"
	}

	messages.SendEvent(&messages.EventSetValue{
		Name:  "voidGen",
		Value: voidGen,
	})
	return true
}

func (w *worldsHandler) setWorldName(val string) bool {
	val = strings.TrimSpace(val)
	if err := validateCaptureName(val); err != nil {
		return w.commandError(err.Error(), "/setname <world name>")
	}
	var target *worldstate.World
	w.currentWorld(func(cur *worldstate.World) { target = cur })
	if target == nil {
		return w.commandError("No active world capture", "/setname <world name>")
	}
	w.wg.Add(1)
	go func() {
		defer w.wg.Done()
		w.menuWorldMu.Lock()
		defer w.menuWorldMu.Unlock()
		if err := w.renameWorldState(target, val); err != nil {
			w.commandError(err.Error(), "/setname <world name>")
			return
		}
		w.session.SendMessage(locale.Loc("worldname_set", locale.Strmap{"Name": val}))
		messages.SendEvent(&messages.EventSetValue{Name: "worldName", Value: val})
	}()
	return true
}

func (w *worldsHandler) SaveAndReset(end bool, dim world.Dimension) {
	w.menuWorldMu.Lock()
	defer w.menuWorldMu.Unlock()
	w.saveAndReset(end, dim)
}

// saveAndReset requires menuWorldMu, so a form action cannot race a capture switch.
func (w *worldsHandler) saveAndReset(end bool, dim world.Dimension) {
	w.saveAndResetWithFeedback(end, dim, false)
}

func (w *worldsHandler) saveAndResetWithFeedback(end bool, dim world.Dimension, showFeedback bool) {
	w.worldStateMu.Lock()
	defer w.worldStateMu.Unlock()
	if w.worldState == nil {
		return
	}
	if dim == nil {
		dim = w.worldState.Dimension()
	}
	if w.session.Server == nil && len(w.worldState.StoredChunks) > 0 {
		return
	}

	worldState := w.worldState
	w.menuResumeWorld, w.menuResume = "", nil
	defer worldState.ReleaseScene()
	w.worldState = nil
	defer messages.UnregisterWorldEditor(worldState.ID)
	defer messages.UnregisterCaptureDiscarder(worldState.ID)
	defer func(regions []messages.WorldRegion) {
		for _, r := range regions {
			messages.UnregisterCaptureDiscarder(r.ID)
		}
	}(append([]messages.WorldRegion{}, w.regions...))

	if len(worldState.StoredChunks) == 0 {
		messages.MarkCaptureDiscarded(worldState.ID)
		if err := worldState.Discard(); err != nil {
			w.log.WithError(err).Warn("Could not close empty transfer state")
		}
		messages.SendEvent(&messages.EventWorldAbandoned{WorldID: worldState.ID})
	}

	if !messages.WorldDeleted(worldState.ID) && len(worldState.StoredChunks) > 0 {
		w.serverState.worldCounter += 1

		var progress *proxy.ExportProgress
		if showFeedback {
			progress = w.session.BeginExportProgress()
		}
		if err := w.saveWorldState(worldState, w.session.Player, w.serverState.behaviorPack, progress); err != nil {
			w.log.Error(err)
			messages.SendEvent(&messages.EventProcessingWorldUpdate{WorldID: worldState.ID, WorldName: worldState.Name, State: "Saving failed"})
		}

	}

	if !end {
		if w.uiRecorder != nil {
			w.uiRecorder.ResetCapture()
		}
		w.serverState.openItemContainers = make(map[byte]*itemContainer)
		w.regions = nil
		worldState, err := worldstate.New(w.ctx, w.serverState.dimensions, w.mapUI.SetChunk)
		if err != nil {
			w.log.Error(err)
		}
		worldState.VoidGen = w.settings.VoidGen
		worldState.Generator = w.settings.Generator
		worldState.SetDimension(dim)
		w.worldState = worldState
		w.openWorldState()
	}
}

func (w *worldsHandler) saveWorldState(worldState *worldstate.World, player proxy.Player, behaviorPack *behaviourpack.Pack, progress *proxy.ExportProgress) (resultErr error) {
	async := false
	finish := func(err error) {
		if progress == nil {
			return
		}
		progress.Close()
		if err != nil {
			w.session.SendMessage(locale.Format("World export failed: %s", err))
			return
		}
		if !messages.WorldDeleted(worldState.ID) {
			w.session.SendExportToast("World export complete", worldState.Name)
		}
	}
	defer func() {
		if !async {
			finish(resultErr)
		}
	}()
	progress.Update("Saving world data", 0.15)
	text := locale.Loc("saving_world", locale.Strmap{"Name": worldState.Name, "Count": len(worldState.StoredChunks)})
	w.log.Info(text)
	w.session.SendMessage(text)

	messages.SendEvent(&messages.EventProcessingWorldUpdate{
		WorldID:   worldState.ID,
		WorldName: worldState.Name,
		State:     "Saving",
	})

	var playerSkins = make(map[uuid.UUID]*protocol.Skin)
	maps.Copy(playerSkins, w.serverState.playerSkins)
	var formImages map[string]string

	playerNBT, err := w.playerData(player)
	if err != nil {
		return err
	}
	if err = w.flushContainerInventories(worldState); err != nil {
		return err
	}
	if w.uiRecorder != nil && w.uiRecorder.HasContent() {
		behaviorPack = behaviorPack.WorldSnapshot(worldState.ID, w.settings.Players)
		dimensionID, _ := world.DimensionID(worldState.Dimension())
		dimensionName := "minecraft:overworld"
		if dimensionID == 1 {
			dimensionName = "minecraft:nether"
		}
		if dimensionID == 2 {
			dimensionName = "minecraft:the_end"
		}
		behaviorPack.SetScript(w.uiRecorder.Script(dimensionName, worldState.ID))
		formImages = w.uiRecorder.Images()
	}
	err = worldState.Save(
		player, playerNBT,
		behaviorPack,
		w.excludedMobs(),
		worldstate.SaveOptions{KeepPlayer: w.keepPlayer(), NPCPlayer: func(id uuid.UUID) bool { return isNPCPlayer(w.serverState.playerXUIDs, id) }, PlayerSkins: playerSkins, Hive: w.serverState.isHive, KnownMaps: w.knownMapsSnapshot(), FormImages: formImages},
		w.capturedGameData(), w.serverState.serverName,
		w.settings.EntityCulling,
		w.serverState.getEntityRenderDistance(),
	)
	if err != nil {
		return err
	}

	progress.Update("Preparing map and region exports", 0.55)
	if w.settings.MapArt && len(w.regions) == 0 {
		if _, _, err := worldState.ExportMapArt(worldState.Folder + "_mapart"); err != nil {
			return err
		}
	}
	w.mapUI.redrawAt(player.Position)
	if len(w.regions) > 0 {
		return w.saveRegionExports(worldState, player, w.regions)
	}
	if err := applyCaptureMetadata(worldState); err != nil {
		return err
	}
	if w.settings.SaveImage {
		if err := w.saveMapImage(worldState); err != nil {
			w.log.Error(err)
		}
	}
	total, active := worldState.EntityCounts(w.serverState.getEntityRenderDistance())
	progress.Update("Writing world archive", 0.85)
	if w.settings.MergeDimensions {
		if err := w.writeWorldArchive(worldState, total, active); err != nil {
			return err
		}
		_, err := w.mergeSavedWorld(w.dimensionMerge, worldState)
		return err
	}
	w.wg.Add(1)
	async = true
	go func() {
		defer w.wg.Done()
		err := w.writeWorldArchive(worldState, total, active)
		finish(err)
		if err != nil {
			w.log.Error(err)
			messages.SendEvent(&messages.EventProcessingWorldUpdate{WorldID: worldState.ID, WorldName: worldState.Name, State: "Saving failed"})
		}
	}()
	return nil
}

func (w *worldsHandler) saveMapImage(worldState *worldstate.World) error {
	return w.saveMapImageWhere(worldState, nil)
}

func (w *worldsHandler) saveMapImageWhere(worldState *worldstate.World, keep func(x, z int32) bool) error {
	imagePath := worldState.Folder + ".png"
	if err := os.MkdirAll(filepath.Dir(imagePath), 0755); err != nil {
		return err
	}
	f, err := os.Create(imagePath)
	if err != nil {
		return err
	}
	encodeErr := png.Encode(f, w.mapUI.ToImageWhere(keep))
	closeErr := f.Close()
	if encodeErr != nil {
		return encodeErr
	}
	if closeErr != nil {
		return closeErr
	}
	worldState.ImagePath = imagePath
	return nil
}

func (w *worldsHandler) writeWorldArchive(worldState *worldstate.World, total, active int) error {
	return messages.WithCaptureWrite(worldState.ID, func() error { return w.writeWorldArchiveLocked(worldState, total, active) })
}

func (w *worldsHandler) writeWorldArchiveLocked(worldState *worldstate.World, total, active int) error {

	messages.SendEvent(&messages.EventProcessingWorldUpdate{
		WorldID:   worldState.ID,
		WorldName: worldState.Name,
		State:     "Writing mcworld file",
	})

	filename := worldState.Folder + ".mcworld"
	f, err := os.Create(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	zw := zip.NewWriter(f)
	utils.ZipCompressPool(zw)
	err = zw.AddFS(os.DirFS(worldState.Folder))
	if err != nil {
		return err
	}
	err = zw.Close()
	if err != nil {
		return err
	}
	w.log.WithFields(logrus.Fields{
		"Entities": fmt.Sprintf("%d (%d)", total, active),
		"Chunks":   len(worldState.StoredChunks),
	}).Info(locale.Loc("saved", locale.Strmap{"Name": filename}))
	messages.SendEvent(&messages.EventFinishedSavingWorld{
		WorldID:   worldState.ID,
		WorldName: worldState.Name,
		Filepath:  filename,
		ImagePath: worldState.ImagePath,
		Chunks:    len(worldState.StoredChunks),
		Entities:  total,
	})
	return nil
}

func (w *worldsHandler) defaultWorldName() string {
	worldName := "world"
	if w.serverState.worldCounter > 0 {
		worldName = fmt.Sprintf("world-%d", w.serverState.worldCounter)
	} else if w.serverState.worldName != "" {
		worldName = w.serverState.worldName
	}
	return worldName
}

func (w *worldsHandler) openWorldState() {
	worldName := utils.MakeValidFilename(w.defaultWorldName())
	serverName := utils.MakeValidFilename(w.serverState.serverName)
	folder := utils.PathData("worlds", serverName, worldName+"--"+w.worldState.ID)

	w.worldState.BiomeRegistry = w.serverState.biomes
	w.worldState.BlockRegistry = w.serverState.blocks
	w.worldState.ResourcePacks = w.session.ActiveResourcePacks()
	w.worldState.Hive = w.serverState.isHive
	w.worldState.OnMapSeen = w.onMapSeen
	w.worldState.BlockEntries = w.serverState.customBlocks
	w.worldState.SkipCustomEntities = !w.settings.SaveCustomEntities
	w.worldState.LocalPlayerUniqueID = w.session.Player.UniqueID
	for _, id := range w.serverState.playerUniqueIDs {
		w.worldState.RegisterScenePlayerID(id)
	}
	w.worldState.StartPos = w.session.Player.Position
	w.worldState.UseHashedRids = w.serverState.useHashedRids
	w.captureSettingsMu.Lock()
	rain, lightning, commands := w.serverState.rainLevel, w.serverState.lightningLevel, w.serverState.captureCommands
	w.captureSettingsMu.Unlock()
	w.worldState.SetWeather(rain, lightning)
	if commands != nil {
		w.worldState.SetCommandsEnabled(*commands)
	}
	w.worldState.Open(w.defaultWorldName(), folder)
	messages.RecordCaptureFolder(w.worldState.ID, w.worldState.Folder)
	// StartGame and dimension transitions can be followed immediately by another
	// transfer. Publish a library entry only after actual terrain arrives.
	state, serverName := w.worldState, w.serverState.serverName
	state.OnFirstChunk = func() {
		messages.SendEvent(&messages.EventWorldOpened{WorldID: state.ID, WorldName: state.Name, Folder: state.Folder, ServerName: serverName, HeightRange: [2]int(state.Range())})
	}
	w.mapUI.SwitchWorld(w.worldState.ID)
	parentID := w.worldState.ID
	discard := func() error {
		w.worldStateMu.Lock()
		defer w.worldStateMu.Unlock()
		if w.worldState != nil && w.worldState.ID == parentID && messages.WorldDeleted(parentID) {
			return w.worldState.Discard()
		}
		return nil
	}
	messages.RegisterCaptureDiscarder(parentID, discard)
	messages.RegisterMetadataEditor(parentID, func(request messages.EditWorld) error {
		if request.Export != nil {
			if err := request.Export.Validate(); err != nil {
				return err
			}
		}
		w.worldStateMu.Lock()
		defer w.worldStateMu.Unlock()
		if w.worldState == nil || w.worldState.ID != parentID {
			return fmt.Errorf("Warte auf das fertige Weltarchiv")
		}
		if request.Spawn != nil {
			bounds := w.worldState.Range()
			if int((*request.Spawn)[1]) < bounds[0] || int((*request.Spawn)[1])+1 > bounds[1] {
				return fmt.Errorf("Spawn point is outside the dimension height")
			}
		}
		messages.StoreWorldMetadata(request)
		return nil
	})
	messages.RegisterWorldEditor(parentID, func(request messages.CreateWorldRegion) (messages.WorldRegion, error) {
		w.worldStateMu.Lock()
		defer w.worldStateMu.Unlock()
		if w.worldState == nil || w.worldState.ID != parentID {
			return messages.WorldRegion{}, fmt.Errorf("This world is no longer being captured")
		}
		for _, region := range w.regions {
			if region.Bounds.Overlaps(request.Bounds) {
				return messages.WorldRegion{}, fmt.Errorf("This region overlaps with %s", region.Name)
			}
		}
		region := messages.WorldRegion{ID: uuid.NewString(), ParentID: parentID, Name: strings.TrimSpace(request.Name), Bounds: request.Bounds, Move: request.Move}
		w.regions = append(w.regions, region)
		messages.RegisterCaptureDiscarder(region.ID, discard)
		if edit := messages.WorldMetadata(parentID); request.Move && edit.Spawn != nil && request.Bounds.Contains((*edit.Spawn)[0]>>4, (*edit.Spawn)[2]>>4) {
			messages.ClearWorldSpawn(parentID)
		}
		messages.SendEvent(&messages.EventWorldRegionCreated{Region: region})
		return region, nil
	})
}

func (w *worldsHandler) renameWorldState(target *worldstate.World, name string) error {
	target.WaitForResourcePacks()
	var err error = fmt.Errorf("No active world capture")
	w.currentWorld(func(current *worldstate.World) {
		if current != target {
			return
		}
		worldName := utils.MakeValidFilename(name)
		serverName := utils.MakeValidFilename(w.serverState.serverName)
		folder := utils.PathData("worlds", serverName, worldName+"--"+target.ID)
		err = target.Rename(name, folder)
		if err != nil && target.Name != name {
			return
		}
		messages.RecordCaptureFolder(target.ID, target.Folder)
		messages.StoreWorldMetadata(messages.EditWorld{WorldID: target.ID, Name: &name})
		if len(target.StoredChunks) > 0 {
			messages.SendEvent(&messages.EventWorldOpened{WorldID: target.ID, WorldName: name, Folder: target.Folder, ServerName: w.serverState.serverName, HeightRange: [2]int(target.Range())})
		}
	})
	return err
}

func (w *worldsHandler) entityInfo(rid uint64) (typeID, nameTag string, ok bool) {
	w.currentWorld(func(world *worldstate.World) {
		if world == nil {
			return
		}
		world.ActEntity(rid, false, func(ent *entity.Entity) error {
			typeID, ok = ent.EntityType, true
			if name, isStr := ent.Metadata[protocol.EntityDataKeyName].(string); isStr {
				nameTag = name
			}
			return nil
		})
		if ok && typeID == worldstate.PlayerEntityType {
			if id, found := world.PlayerUUID(rid); found {
				typeID = worldstate.PlayerEntityID(id)
			}
		}
	})
	return
}
