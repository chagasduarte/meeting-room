import * as Phaser from 'phaser';
import type { CharacterCatalog, NetworkAdapter, Notifier, VoiceAdapter } from '../ports';
import { PlayerRepository } from '../repository/PlayerRepository';
import { AnimationManager } from '../systems/animations/AnimationManager';
import { AssetLoader } from '../systems/network/AssetLoader';
import { NetworkManager } from '../systems/network/NetworkSystem';
import { RemoteInterpolationSystem } from '../systems/network/RemoteInterpolationSystem';
import { PlayerSyncSystem } from '../systems/player/PlayerSyncSystem';
import { PlayerSystem } from '../systems/player/PlayerSystem';
import { VoiceProximitySystem } from '../systems/voice/VoiceProximitySystem';
import { InterestManagementSystem } from '../systems/word/InterestManagementSystem';
import { SpatialHashGrid } from '../systems/word/SpatialHashGrid';
import { SPATIAL_PROXIMITY } from '../systems/word/ProximityConfig';
import { WorldSystem } from '../systems/word/WorldSystem';
import { MapManager } from '../maps/MapMananger';

export class MainScene extends Phaser.Scene {
  public playerSystem!: PlayerSystem;
  public worldSystem!: WorldSystem;
  public animManager!: AnimationManager;
  private spatialGrid = new SpatialHashGrid();
  private interestSystem = new InterestManagementSystem();
  private voiceProximitySystem!: VoiceProximitySystem;
  private networkManager!: NetworkManager;
  private playerSync!: PlayerSyncSystem;
  private assetLoader!: AssetLoader;
  private mapManager!: MapManager;
  private proximityElapsed = 100;
  /** Notificado a cada troca de mapa concluída (inclusive a carga inicial). */
  onRoomChanged?: (room: string) => void;
  private disposed = false;

  constructor(
    public network: NetworkAdapter,
    private notifier: Notifier,
    private voice: VoiceAdapter,
    private catalog: CharacterCatalog,
    private assetsBaseUrl: string
  ) {
    super({ key: 'MainScene' });
  }

  create(): void {
    if (this.disposed) return;
    void this.catalog.ensureLoaded();
    this.events.once('shutdown', this.dispose, this);
    this.events.once('destroy', this.dispose, this);
    this.worldSystem = new WorldSystem(this);
    this.worldSystem.init();
    this.assetLoader = new AssetLoader(this, this.assetsBaseUrl);
    this.mapManager = new MapManager(this.assetLoader, this);
    this.animManager = new AnimationManager(this);
    const sync = this.playerSync = new PlayerSyncSystem(this.assetLoader, this.animManager, this.network, this.catalog, this.voice);
    this.networkManager = new NetworkManager(this.network, sync);
    this.playerSystem = new PlayerSystem(this, this.network, this.catalog, new PlayerRepository(), this.networkManager, new RemoteInterpolationSystem());
    sync.setPlayerSystem(this.playerSystem);
    sync.setMapManager(this.mapManager);
    this.voiceProximitySystem = new VoiceProximitySystem(this.voice, this.notifier);
    this.cameras.main.setZoom(1.5);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setDeadzone(100, 80);
    this.networkManager.start();
  }

  override update(_: number, delta: number): void {
    if (this.disposed || this.network.getState() !== 'active' || this.mapManager.isTransitioning) 
      return;

    const player = this.playerSystem.getPlayer();
    if (!player) 
      return;
    
    this.playerSystem.update(delta);
    this.proximityElapsed += delta;
    if (this.proximityElapsed < 100) return;
    this.proximityElapsed = 0;
    this.spatialGrid.clear();
    this.playerSystem.getRemotePlayers().forEach(remote => this.spatialGrid.insert(remote));
    const nearby = this.spatialGrid.queryRadius(player.x, player.y, SPATIAL_PROXIMITY.visibilityRadius);
    this.interestSystem.updatePlayerVisibility(player, nearby);
    this.voiceProximitySystem.update(player, nearby);
  }

  clearRemotePlayers(): void { this.playerSync.clearRemotePlayers(); }

  changeMap(mapId: string): Promise<void> { return this.mapManager.changeMap(mapId); }

  placeBomb(): void { this.mapManager.placeBomb(); }

  setMoveInput(x: number, y: number): void { this.playerSystem?.setVirtualInput(x, y); }

  attack(): void { this.playerSystem?.triggerAttack(); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.networkManager?.cleanup();
    this.voiceProximitySystem?.dispose();
    this.interestSystem.dispose();
    this.mapManager?.dispose();
    this.playerSystem?.dispose();
    this.worldSystem?.dispose();
    this.assetLoader?.dispose();
    this.spatialGrid.clear();
    this.notifier.clearAll();
    this.events?.off('shutdown', this.dispose, this);
    this.events?.off('destroy', this.dispose, this);
  }
}
