import { BaseMap } from '../BaseMap';

const OBJECTS = 'assets/maps/Undead/Objects_separately';
const TILES = 'assets/maps/Undead/tiles';

/** Quantidade de detalhes de chão extraídos de Details.png (tiles/decal_00..NN). */
const DECAL_COUNT = 35;

/** [chave da textura, arquivo em Objects_separately] */
const OBJECT_FILES: Array<[string, string]> = [
    ['tree1', 'Tree_shadow1_1'], ['tree2', 'Tree_shadow2_1'], ['tree3', 'Tree_shadow3_1'], ['treeSmall', 'Tree_shadow1_2'],
    ['deadTree1', 'Dead_tree_shadow1_1'], ['deadTree3', 'Dead_tree_shadow3_1'],
    ['ruin1', 'Ruin_shadow1_1'], ['ruin2', 'Ruin_shadow1_2'], ['ruin3', 'Ruin_shadow2_1'], ['ruinSmall', 'Ruin_shadow1_3'],
    ['grave1', 'Grave_shadow1_1'], ['grave2', 'Grave_shadow1_4'], ['grave3', 'Grave_shadow2_1'], ['grave4', 'Grave_shadow2_5'],
    ['grave5', 'Grave_shadow2_9'], ['grave6', 'Grave_shadow3_1'], ['grave7', 'Grave_shadow3_4'], ['grave8', 'Grave_shadow3_9'],
    ['crystal1', 'Crystal_shadow1_1'], ['crystal2', 'Crystal_shadow2_1'], ['crystal3', 'Crystal_shadow3_1'],
    ['rock1', 'Rock_shadow1_1'], ['rock2', 'Rock_shadow2_1'], ['rock3', 'Rock_shadow3_1'], ['rock4', 'Rock_shadow1_3'],
    ['lich', 'Lich_shadow1'], ['skulls', 'Pile_sculls_shadow1'], ['skullDoor', 'Scull_door_shadow1'],
    ['arm1', 'Dead_arm_shadow1_1'], ['arm2', 'Dead_arm_shadow2_1'],
    ['thorn', 'Thorn_plant_shadow1_1'], ['thornSmall', 'Thorn_plant_shadow1_3'],
    ['plant1', 'Plant_shadow1_1'], ['plant2', 'Plant_shadow1_2'],
    ['log', 'Broken_tree_shadow1_1'], ['stump', 'Broken_tree_shadow1_4'],
    ['ribs', 'Bones_shadow1_10'], ['horn', 'Bones_shadow1_11'], ['boneSkull', 'Bones_shadow1_12'], ['bone', 'Bones_shadow1_13'],
];

const GRAVES = ['grave1', 'grave2', 'grave3', 'grave4', 'grave5', 'grave6', 'grave7', 'grave8'];
const BIG_TREES = ['tree1', 'tree2', 'tree3', 'deadTree1', 'deadTree3'];
const BONES = ['ribs', 'horn', 'boneSkull', 'bone'];
const ROCKS = ['rock1', 'rock2', 'rock3', 'rock4'];

interface Rect { x: number; y: number; w: number; h: number }

/** Gerador pseudoaleatório com semente: todos os jogadores veem exatamente o mesmo mapa. */
function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Mapa exclusivo do front React, montado com o pacote de imagens "Undead". */
export class UndeadMap extends BaseMap {
    public override readonly mapName = 'Terras Mortas';

    protected override mapWidth = 1600;   // 25 tiles
    protected override mapHeight = 1280;  // 20 tiles

    // Ao sul da trilha, longe da porta-caveira (que é um gatilho de saída).
    public override readonly spawnPoint = { x: 800, y: 1070 };

    private readonly rand = mulberry32(1337);
    /** Áreas que o cenário aleatório não pode ocupar (trilha, praça, entrada). */
    private readonly keepClear: Rect[] = [
        { x: 720, y: 690, w: 160, h: 590 },   // trilha
        { x: 560, y: 430, w: 480, h: 420 },   // praça
    ];

    protected loadAssets(): Promise<void> {
        const images = [
            { key: 'undead-ground', url: `${TILES}/ground_rock.png` },
            { key: 'undead-cobble', url: `${TILES}/path_cobble.png` },
            ...OBJECT_FILES.map(([key, file]) => ({ key: `undead-${key}`, url: `${OBJECTS}/${file}.png` })),
            ...Array.from({ length: DECAL_COUNT }, (_, i) => ({ key: `undead-decal${i}`, url: `${TILES}/decal_${String(i).padStart(2, '0')}.png` })),
        ];
        return this.assetLoader.loadImages(images);
    }

    protected buildMap(): void {
        this.addFloor('undead-ground');
        this.scatterDecals(90);

        // Trilha de pedra do portão até a praça, e a praça central.
        this.addCarpet('undead-cobble', 800, 960, 128, 540);
        this.addCarpet('undead-cobble', 800, 640, 448, 384);

        this.buildGate();
        this.buildPlaza();
        this.buildRuins();
        this.buildGraveyard();
        this.buildDeadForest();
        this.scatterScenery();
        this.buildPerimeter();

        this.addRoomTitlePlate(this.mapName, 800, 36);
    }

    // ---- peças do cenário ----

    /** Saída: porta em forma de caveira ao sul, ladeada por ruínas. */
    private buildGate(): void {
        this.addPortal(800, 1216, 'undead-skullDoor', 'main', 64, 64);
        this.addDoorLabel('Salão Principal', 800, 1170);
        this.prop('ruin1', 680, 1262, { box: [88, 36] });
        this.prop('ruin2', 920, 1262, { box: [88, 36] });
    }

    private buildPlaza(): void {
        this.prop('lich', 800, 760, { box: [150, 44] });
        this.prop('skulls', 600, 660, { box: [72, 30] });
        this.prop('skulls', 1000, 660, { box: [72, 30] });
        const crystals = ['crystal1', 'crystal2', 'crystal3', 'crystal2'];
        [[630, 520], [970, 520], [630, 800], [970, 800]].forEach(([x, y], i) => {
            this.prop(crystals[i]!, x!, y!, { box: [30, 18] });
        });
    }

    private buildRuins(): void {
        this.prop('ruin1', 250, 330, { box: [96, 40] });
        this.prop('ruin2', 540, 310, { box: [96, 40] });
        this.prop('ruin3', 1060, 320, { box: [96, 40] });
        this.prop('ruin1', 1340, 340, { box: [96, 40] });
        this.prop('ruinSmall', 800, 290, { box: [40, 24] });
        this.prop('skulls', 400, 330, {});
        this.prop('skulls', 1200, 340, {});
    }

    /** Cemitério a oeste: fileiras de lápides com alguns braços saindo da terra. */
    private buildGraveyard(): void {
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 6; col++) {
                if (this.rand() < 0.18) continue;
                const x = 150 + col * 62 + (this.rand() - 0.5) * 10;
                const y = 450 + row * 64 + (this.rand() - 0.5) * 8;
                this.prop(GRAVES[Math.floor(this.rand() * GRAVES.length)]!, x, y, { box: [22, 12] });
            }
        }
        this.prop('arm1', 220, 400, {});
        this.prop('arm2', 410, 980, {});
        this.prop('arm1', 160, 1010, {});
    }

    /** Floresta morta a leste: árvores secas, espinhos e troncos caídos. */
    private buildDeadForest(): void {
        const placed: Array<{ x: number; y: number }> = [];
        for (let attempt = 0; attempt < 160 && placed.length < 15; attempt++) {
            const x = 1090 + this.rand() * 390;
            const y = 480 + this.rand() * 600;
            if (placed.some(p => Math.hypot(p.x - x, p.y - y) < 96) || this.blocked(x, y)) continue;
            placed.push({ x, y });
            this.prop(BIG_TREES[Math.floor(this.rand() * BIG_TREES.length)]!, x, y, { box: [34, 18] });
        }
        for (let i = 0; i < 5; i++) this.prop('thorn', 1100 + this.rand() * 360, 520 + this.rand() * 560, {});
        this.prop('log', 1250, 1130, {});
        this.prop('log', 1130, 440, {});
        this.prop('stump', 1400, 1090, { box: [26, 16] });
    }

    /** Rochas, ossos e plantas secas espalhados pelo resto do mapa. */
    private scatterScenery(): void {
        const free = (): { x: number; y: number } | undefined => {
            for (let attempt = 0; attempt < 30; attempt++) {
                const x = 110 + this.rand() * (this.mapWidth - 220);
                const y = 200 + this.rand() * (this.mapHeight - 400);
                if (!this.blocked(x, y)) return { x, y };
            }
            return undefined;
        };
        for (let i = 0; i < 12; i++) { const p = free(); if (p) this.prop(ROCKS[i % ROCKS.length]!, p.x, p.y, { box: [34, 18] }); }
        for (let i = 0; i < 18; i++) { const p = free(); if (p) this.prop(BONES[i % BONES.length]!, p.x, p.y, {}); }
        for (let i = 0; i < 10; i++) { const p = free(); if (p) this.prop(i % 2 ? 'plant1' : 'plant2', p.x, p.y, {}); }
        for (let i = 0; i < 6; i++) { const p = free(); if (p) this.prop('thornSmall', p.x, p.y, {}); }
    }

    /** Muros invisíveis nas bordas e uma moldura de árvores mortas por fora do jogo. */
    private buildPerimeter(): void {
        const w = this.mapWidth, h = this.mapHeight;
        this.addWallCollision(w / 2, 16, w, 32);
        this.addWallCollision(w / 2, h - 16, w, 32);
        this.addWallCollision(16, h / 2, 32, h);
        this.addWallCollision(w - 16, h / 2, 32, h);

        const tree = () => BIG_TREES[Math.floor(this.rand() * BIG_TREES.length)]!;
        for (let x = 70; x < w - 40; x += 92) this.prop(tree(), x + this.rand() * 24, 120, {});
        for (let x = 70; x < w - 40; x += 92) {
            if (Math.abs(x - 800) < 150) continue; // deixa a porta livre
            this.prop(tree(), x + this.rand() * 24, h - 14, {});
        }
        for (let y = 230; y < h - 100; y += 100) {
            this.prop(tree(), 50 + this.rand() * 20, y, {});
            this.prop(tree(), w - 50 - this.rand() * 20, y, {});
        }
    }

    // ---- utilitários ----

    private blocked(x: number, y: number): boolean {
        return this.keepClear.some(r => x > r.x - 40 && x < r.x + r.w + 40 && y > r.y - 40 && y < r.y + r.h + 40);
    }

    /**
     * Objeto ancorado pelos pés em (x, y), ordenado por profundidade (Y).
     * `box` cria uma colisão [largura, altura] centrada na base do objeto.
     */
    private prop(name: string, x: number, y: number, options: { box?: [number, number] }): void {
        const sprite = this.scene.add.image(x, y, `undead-${name}`).setOrigin(0.5, 1).setDepth(y - 24);
        this.registerObject(sprite);
        if (options.box) this.addWallCollision(x, y - options.box[1] / 2 - 4, options.box[0], options.box[1]);
    }

    /** Rachaduras e pedrinhas no chão, em posições fixas (semente) e sem cobrir a trilha. */
    private scatterDecals(count: number): void {
        for (let i = 0; i < count; i++) {
            const x = 70 + this.rand() * (this.mapWidth - 140);
            const y = 160 + this.rand() * (this.mapHeight - 260);
            const n = Math.floor(this.rand() * DECAL_COUNT);
            const decal = this.scene.add.image(x, y, `undead-decal${n}`).setDepth(-80).setAlpha(0.85);
            this.registerObject(decal);
        }
    }
}
