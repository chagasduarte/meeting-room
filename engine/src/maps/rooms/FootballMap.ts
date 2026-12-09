import type * as Phaser from 'phaser';
import { BaseMap } from '../BaseMap';
import type { FootballNetworkState } from '../../contracts/network';

const LINE = 0xffffff;
const LINE_ALPHA = 0.85;
const LINE_WIDTH = 4;

export class FootballMap extends BaseMap {
    public override readonly mapName = 'Campo de Futebol';

    // 20 colunas x 12 linhas (1280 x 768 px)
    protected override mapWidth = 1280;
    protected override mapHeight = 768;

    // Ponto de spawn: Círculo central, ligeiramente ao sul da marca da bola
    public override readonly spawnPoint = { x: 640, y: 460 };

    // Gramado: x 128..1152, y 160..640 (entre as paredes de 64 px e a arquibancada norte de 128 px)
    private readonly pitch = { left: 128, right: 1152, top: 160, bottom: 640 };

    // Elementos da bola jogável e placar
    public ball?: Phaser.GameObjects.Sprite | Phaser.GameObjects.TileSprite;
    private ballShadow?: Phaser.GameObjects.Arc;
    private playerCollider?: Phaser.Physics.Arcade.Collider;
    private wallCollider?: Phaser.Physics.Arcade.Collider;
    private isGoalScored = false;
    private scoreLeft = 0;
    private scoreRight = 0;
    private scoreboardText?: Phaser.GameObjects.Text;
    private goalBanner?: Phaser.GameObjects.Text;
    private resetTimer?: Phaser.Time.TimerEvent;
    private readonly ballRadius = 11;
    private isHost = true;
    private syncElapsed = 0;
    private networkSubscription?: () => void;

    public override async create(): Promise<void> {
        await super.create();
        if (this.scene.network) {
            this.isHost = false;
            this.networkSubscription = this.scene.network.on('footballState', state => this.applyNetworkState(state));
        }
    }

    private applyNetworkState(state: FootballNetworkState): void {
        if (!this.ball) return;
        const wasHost = this.isHost;
        this.isHost = state.hostId === this.scene.network.getPlayerId();
        const body = (this.ball as any).body as Phaser.Physics.Arcade.Body | undefined;
        if (!this.isHost || !wasHost) {
            this.ball.setPosition(state.x, state.y);
            body?.setVelocity?.(this.isHost ? state.vx : 0, this.isHost ? state.vy : 0);
        }
        if (body) body.enable = this.isHost;
        this.ballShadow?.setPosition?.(state.x, state.y + 6);
        this.scoreLeft = state.scoreLeft;
        this.scoreRight = state.scoreRight;
        this.isGoalScored = state.isGoalScored;
        this.updateScoreboard();
    }

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'field-grass', url: 'assets/maps/textures/floor_ground_grass.png' },
            { key: 'field-wall', url: 'assets/maps/textures/wall_brick_stone_center.png' },
            { key: 'field-wall-left', url: 'assets/maps/textures/wall_brick_stone_left.png' },
            { key: 'field-wall-right', url: 'assets/maps/textures/wall_brick_stone_right.png' },
            { key: 'field-wall-pillar', url: 'assets/maps/textures/wall_brick_stone_both.png' },
            { key: 'field-wall-banner', url: 'assets/maps/textures/wall_brick_stone_center_banner.png' },
            { key: 'field-gate', url: 'assets/maps/textures/door_metal_gate.png' },
            { key: 'south-trim', url: 'assets/maps/textures/floor_stone_trimsheet.png' },
            { key: 'field-ball', url: 'assets/maps/textures/soccer_ball.png' }
        ]);
    }

    protected buildMap(): void {
        const { left, right, top, bottom } = this.pitch;
        const midX = (left + right) / 2;
        const midY = (top + bottom) / 2;

        // 1. Gramado com faixas de corte alternadas
        this.addFloor('field-grass');
        for (let x = left, i = 0; x < right; x += 128, i++) {
            if (i % 2 === 0) this.addShape(x + 64, midY, 128, bottom - top, 0x000000, 0.12, -90);
        }

        this.addRoomTitlePlate(this.mapName, 448, 24);

        // 2. Paredes: arquibancada norte com o portão de volta ao Lado de Fora
        this.buildModularNorthWall({
            leftCornerTexture: 'field-wall-left',
            centerTexture: 'field-wall',
            rightCornerTexture: 'field-wall-right',
            columnOverrides: { 4: 'field-wall-banner', 15: 'field-wall-banner' },
            doors: [{ column: 9, texture: 'field-gate', targetMap: 'Out', label: 'Lado de Fora' }]
        });
        this.buildPerimeterWalls({
            leftTexture: 'field-wall-pillar',
            rightTexture: 'field-wall-pillar',
            southTexture: 'south-trim'
        });

        // 3. Marcações do campo
        this.outline(midX, midY, right - left, bottom - top);                // linhas laterais e de fundo
        this.addShape(midX, midY, LINE_WIDTH, bottom - top, LINE, LINE_ALPHA, -45); // linha do meio
        this.addCircle(midX, midY, 72);                                      // círculo central
        this.addShape(midX, midY, 10, 10, LINE, LINE_ALPHA, -45);            // marca central

        // side: -1 = gol da esquerda, +1 = gol da direita (o gol fica fora do gramado, as áreas dentro)
        for (const side of [-1, 1] as const) {
            const edgeX = side < 0 ? left : right;
            this.outline(edgeX - side * 80, midY, 160, 280);                 // grande área
            this.outline(edgeX - side * 32, midY, 64, 140);                  // pequena área
            this.addShape(edgeX - side * 112, midY, 8, 8, LINE, LINE_ALPHA, -45); // marca do pênalti
            this.buildGoal(edgeX, midY, side);
        }

        // 4. Placar do jogo no topo do campo
        this.buildScoreboard(midX, 142);

        // 5. Instanciar a bola jogável no centro do gramado
        this.spawnBall(midX, midY);

        // 6. Registrar loop de atualização para física, chutes e detecção de gols
        this.scene?.events?.on?.('update', this.onSceneUpdate, this);
    }

    /** Gol com travessas e fundo sólidos; a boca fica aberta para a bola e os jogadores. */
    private buildGoal(edgeX: number, midY: number, side: -1 | 1): void {
        const depth = 48;
        const mouth = 128;
        const backX = edgeX + side * depth;
        this.addShape(edgeX + side * depth / 2, midY, depth, mouth, LINE, 0.15, -44);
        this.outline(edgeX + side * depth / 2, midY, depth, mouth);

        this.addWallCollision(edgeX + side * depth / 2, midY - mouth / 2, depth, 8);
        this.addWallCollision(edgeX + side * depth / 2, midY + mouth / 2, depth, 8);
        this.addWallCollision(backX, midY, 8, mouth + 8);
    }

    /** Spawna a bola de futebol com sombra e propriedades de física arcade. */
    private spawnBall(x: number, y: number): void {
        // Sombra sob a bola para dar profundidade 2.5D
        const add = this.scene?.add as unknown as {
            circle?: (x: number, y: number, r: number, color?: number, alpha?: number) => Phaser.GameObjects.Arc;
            sprite?: (x: number, y: number, texture: string) => Phaser.GameObjects.Sprite;
            tileSprite?: (x: number, y: number, w: number, h: number, texture: string) => Phaser.GameObjects.TileSprite;
        };
        if (add && typeof add.circle === 'function') {
            this.ballShadow = add.circle(x, y + 6, this.ballRadius - 1, 0x000000, 0.35);
            this.ballShadow.setDepth?.(14);
            this.registerObject(this.ballShadow);
        }

        let sprite: any;
        if (this.scene?.physics?.add?.sprite) {
            sprite = this.scene.physics.add.sprite(x, y, 'field-ball');
        } else if (add?.sprite) {
            sprite = add.sprite(x, y, 'field-ball');
        } else if (add?.tileSprite) {
            sprite = add.tileSprite(x, y, 24, 24, 'field-ball');
        }

        if (sprite) {
            sprite.setDepth?.(15);
            sprite.setCircle?.(this.ballRadius, 1, 1);
            sprite.setBounce?.(0.75, 0.75);
            sprite.setDrag?.(180, 180);
            sprite.setMaxVelocity?.(520, 520);
            sprite.setMass?.(0.35);
            sprite.setCollideWorldBounds?.(true);

            this.ball = sprite;
            this.registerObject(sprite);

            // Colisão da bola com as paredes, arquibancadas e traves do campo
            if (this.scene?.physics?.add?.collider && this.scene?.worldSystem?.walls) {
                this.wallCollider = this.scene.physics.add.collider(sprite, this.scene.worldSystem.walls);
            }
        }
    }

    /** Constrói o placar estético na parte superior central do estádio. */
    private buildScoreboard(x: number, y: number): void {
        const add = this.scene?.add as unknown as {
            text?: (x: number, y: number, text: string, style: object) => Phaser.GameObjects.Text;
        };
        if (!add || typeof add.text !== 'function') return;

        this.scoreboardText = add.text(x, y, this.getScoreboardString(), {
            fontSize: '11px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            color: '#f8fafc',
            backgroundColor: '#090d16dd',
            padding: { left: 12, right: 12, top: 4, bottom: 4 },
            stroke: '#1e293b',
            strokeThickness: 2,
            align: 'center'
        });
        this.scoreboardText.setOrigin?.(0.5);
        this.scoreboardText.setDepth?.(120);
        this.registerObject(this.scoreboardText as unknown as Phaser.GameObjects.GameObject);

        // Banner flutuante de GOOOOOOL (inicialmente invisível)
        this.goalBanner = add.text(x, y + 250, '⚽  GOOOOOOOOOL!  ⚽', {
            fontSize: '28px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            color: '#fbbf24',
            backgroundColor: '#020617ee',
            padding: { left: 24, right: 24, top: 10, bottom: 10 },
            stroke: '#78350f',
            strokeThickness: 5,
            align: 'center'
        });
        this.goalBanner.setOrigin?.(0.5);
        this.goalBanner.setDepth?.(2500);
        this.goalBanner.setVisible?.(false);
        this.registerObject(this.goalBanner as unknown as Phaser.GameObjects.GameObject);
    }

    private getScoreboardString(): string {
        return `⚽  AZUL  ${this.scoreLeft}  ×  ${this.scoreRight}  VERMELHO  ⚽`;
    }

    private updateScoreboard(): void {
        if (this.scoreboardText && typeof this.scoreboardText.setText === 'function') {
            this.scoreboardText.setText(this.getScoreboardString());
        }
    }

    /** Loop de frame: sincroniza física da bola, chutes dos jogadores e detecção de gols. */
    private onSceneUpdate = (_time: number, delta: number): void => {
        if (!this.ball || !this.isHost) return;

        // 1. Conecta o colisor do jogador local assim que o personagem estiver pronto na cena
        if (!this.playerCollider && this.scene?.physics?.add) {
            const player = this.scene.playerSystem?.getPlayer?.();
            if (player && this.ball) {
                this.playerCollider = this.scene.physics.add.collider(player, this.ball, () => {
                    this.kickBall(player);
                });
            }
        }

        // 2. Chute com força e precisão quando o jogador colide ou aperta ataque ('X') próximo à bola
        const player = this.scene?.playerSystem?.getPlayer?.();
        if (player && this.ball) {
            const dist = Math.hypot(this.ball.x - player.x, this.ball.y - (player.y + 16));
            if (dist < 44) {
                const attackDown = this.scene.input?.keyboard?.keys?.[88]?.isDown || // KeyCode 88 = 'X'
                                   (player as any).currentState === 3; // PlayerState.ATTACK
                if (attackDown) {
                    this.kickBall(player, 460); // Chute potente!
                }
            }
        }

        // 3. Interação com outros jogadores remotos no multiplayer
        const remotes = this.scene?.playerSystem?.getRemotePlayers?.() || [];
        for (const remote of remotes) {
            const dist = Math.hypot(this.ball.x - remote.x, this.ball.y - (remote.y + 16));
            if (dist < 34) {
                this.kickBall(remote, 250);
            }
        }

        // 4. Efeitos visuais da bola: sombra alinhada e rotação realista conforme rola
        if (this.ballShadow && typeof this.ballShadow.setPosition === 'function') {
            this.ballShadow.setPosition(this.ball.x, this.ball.y + 6);
        }

        const body = (this.ball as any).body as Phaser.Physics.Arcade.Body | undefined;
        if (body && body.velocity) {
            const speed = Math.hypot(body.velocity.x, body.velocity.y);
            if (speed > 6 && delta > 0) {
                this.ball.rotation += (body.velocity.x * (delta / 1000)) * 0.18;
            }
        }

        // 5. Detecção de Gol: ultrapassar a linha de fundo dentro da boca da trave (y: 340..460)
        if (!this.isGoalScored) {
            const midY = (this.pitch.top + this.pitch.bottom) / 2; // 400
            const goalTop = midY - 60;   // 340
            const goalBottom = midY + 60; // 460

            if (this.ball.y >= goalTop && this.ball.y <= goalBottom) {
                // Linha de gol da esquerda (x < 118) -> Gol do Time Vermelho!
                if (this.ball.x < 118) {
                    this.triggerGoal('left');
                }
                // Linha de gol da direita (x > 1162) -> Gol do Time Azul!
                else if (this.ball.x > 1162) {
                    this.triggerGoal('right');
                }
            }
        }

        // 6. Segurança perimetral: se a bola de alguma forma atravessar limites externos
        if (this.ball.x < 50 || this.ball.x > 1230 || this.ball.y < 120 || this.ball.y > 680) {
            this.resetBall();
        }
        if (this.scene.network && (this.syncElapsed += delta) >= 100) {
            this.syncElapsed = 0;
            const body = (this.ball as any).body as Phaser.Physics.Arcade.Body | undefined;
            this.scene.network.emit('footballBallState', {
                x: this.ball.x, y: this.ball.y, vx: body?.velocity.x ?? 0, vy: body?.velocity.y ?? 0,
                scoreLeft: this.scoreLeft, scoreRight: this.scoreRight, isGoalScored: this.isGoalScored
            });
        }
    };

    /** Aplica impulso vetorial à bola baseado na direção e velocidade do jogador. */
    public kickBall(player: Phaser.GameObjects.Sprite, powerOverride?: number): void {
        if (!this.isHost || !this.ball || !(this.ball as any).body) return;
        const bBody = (this.ball as any).body as Phaser.Physics.Arcade.Body;
        const pBody = (player as any).body as Phaser.Physics.Arcade.Body | undefined;

        // Ponto de contato nos pés do personagem
        const px = player.x;
        const py = player.y + 16;
        let dx = this.ball.x - px;
        let dy = this.ball.y - py;
        const dist = Math.hypot(dx, dy) || 1;
        let nx = dx / dist;
        let ny = dy / dist;

        let kickSpeed = powerOverride;
        if (!kickSpeed) {
            const pSpeed = pBody?.velocity ? Math.hypot(pBody.velocity.x, pBody.velocity.y) : 0;
            kickSpeed = Math.max(pSpeed * 1.55, 230);
        }

        // Mescla com o vetor de movimento do jogador se estiver correndo
        if (pBody?.velocity && (pBody.velocity.x !== 0 || pBody.velocity.y !== 0)) {
            const pvLen = Math.hypot(pBody.velocity.x, pBody.velocity.y);
            nx = nx * 0.55 + (pBody.velocity.x / pvLen) * 0.45;
            ny = ny * 0.55 + (pBody.velocity.y / pvLen) * 0.45;
            const len = Math.hypot(nx, ny) || 1;
            nx /= len;
            ny /= len;
        }

        if (typeof bBody.setVelocity === 'function') {
            bBody.setVelocity(nx * kickSpeed, ny * kickSpeed);
        }
    }

    /** Executa comemoração de gol, tremor de tela, pontuação e agendamento de reinício. */
    private triggerGoal(side: 'left' | 'right'): void {
        if (this.isGoalScored) return;
        this.isGoalScored = true;

        if (side === 'left') {
            this.scoreRight++;
        } else {
            this.scoreLeft++;
        }
        this.updateScoreboard();

        // Tremor sutil da câmera para impacto do gol
        this.scene.cameras?.main?.shake?.(350, 0.006);

        // Mensagem de comemoração flutuante
        const scoringTeam = side === 'left' ? 'TIME VERMELHO' : 'TIME AZUL';
        if (this.goalBanner) {
            if (typeof this.goalBanner.setText === 'function') {
                this.goalBanner.setText(`⚽  GOOOOOOOL DO ${scoringTeam}!  ⚽`);
            }
            if (typeof this.goalBanner.setVisible === 'function') {
                this.goalBanner.setVisible(true);
            }
        }

        // Reposiciona a bola no centro após a comemoração
        this.resetTimer = this.scene.time?.delayedCall?.(2200, () => {
            this.resetBall();
        });
    }

    /** Reposiciona a bola no círculo central e restaura a posse neutra. */
    public resetBall(): void {
        if (!this.ball) return;
        const { left, right, top, bottom } = this.pitch;
        const midX = (left + right) / 2;
        const midY = (top + bottom) / 2;

        if (typeof this.ball.setPosition === 'function') {
            this.ball.setPosition(midX, midY);
        }
        const body = (this.ball as any).body as Phaser.Physics.Arcade.Body | undefined;
        if (body && typeof body.setVelocity === 'function') {
            body.setVelocity(0, 0);
        }
        this.ball.rotation = 0;
        if (this.ballShadow && typeof this.ballShadow.setPosition === 'function') {
            this.ballShadow.setPosition(midX, midY + 6);
        }
        this.isGoalScored = false;
        if (this.goalBanner && typeof this.goalBanner.setVisible === 'function') {
            this.goalBanner.setVisible(false);
        }
    }

    // As formas só dependem de métodos opcionais do Phaser para não quebrar cenas simuladas.
    private addShape(x: number, y: number, w: number, h: number, color: number, alpha: number, depth: number): void {
        const add = this.scene?.add as unknown as {
            rectangle?: (x: number, y: number, w: number, h: number, c: number, a: number) => Phaser.GameObjects.Rectangle;
        };
        if (!add || typeof add.rectangle !== 'function') return;
        const rect = add.rectangle(x, y, w, h, color, alpha);
        rect.setDepth?.(depth);
        this.registerObject(rect);
    }

    private outline(cx: number, cy: number, w: number, h: number): void {
        const t = LINE_WIDTH;
        this.addShape(cx, cy - h / 2, w + t, t, LINE, LINE_ALPHA, -45);
        this.addShape(cx, cy + h / 2, w + t, t, LINE, LINE_ALPHA, -45);
        this.addShape(cx - w / 2, cy, t, h, LINE, LINE_ALPHA, -45);
        this.addShape(cx + w / 2, cy, t, h, LINE, LINE_ALPHA, -45);
    }

    private addCircle(x: number, y: number, radius: number): void {
        const add = this.scene?.add as unknown as {
            circle?: (x: number, y: number, r: number) => Phaser.GameObjects.Arc;
        };
        if (!add || typeof add.circle !== 'function') return;
        const circle = add.circle(x, y, radius);
        circle.setStrokeStyle?.(LINE_WIDTH, LINE, LINE_ALPHA);
        circle.setDepth?.(-45);
        this.registerObject(circle);
    }

    public override destroy(): void {
        this.networkSubscription?.();
        this.scene?.events?.off?.('update', this.onSceneUpdate, this);
        this.playerCollider?.destroy();
        this.playerCollider = undefined;
        this.wallCollider?.destroy();
        this.wallCollider = undefined;
        this.resetTimer?.remove?.(false);
        this.resetTimer = undefined;
        super.destroy();
    }
}
