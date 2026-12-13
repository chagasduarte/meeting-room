import { createDefaultAppearance, Gender, Player, PlayerAppearance } from "../models/player";

export class PlayerManager {
    private players = new Map<string, Player>();

    /**
     * Cria um jogador pela identidade estável definida no join.
     * Note que aqui ele ainda não tem spriteKey nem folder, 
     * pois ainda não passou pela tela de login.
     */
    addPlayer(id: string): Player {
        const existingPlayer = this.players.get(id);
        if (existingPlayer) return existingPlayer;

        const newPlayer: Player = {
            id: id,
            playerId: id,
            x: 400, // Posição inicial padrão (meio do mapa)
            y: 300,
            spriteKey: "", // Começa vazio
            folder: "", // Começa vazio
            name: "Conectando...", // Placeholder
            anim: "",
            flipX: false,
            color: 0,
            hp: 100,
            maxHp: 100,
            room: "", // Começa vazio
            gender: "male",
            appearance: createDefaultAppearance("male")
        };

        this.players.set(id, newPlayer);
        return newPlayer;
    }

    /**
     * Atualiza os dados do herói após a escolha na tela de Login.
     * Agora aceitamos também 'name', 'room', 'gender' e 'appearance'.
     */
    updatePlayerSkin(
        id: string,
        heroKey: string,
        folder: string,
        name: string,
        room: string,
        gender?: Gender,
        appearance?: PlayerAppearance
    ): Player | null {
        const player = this.players.get(id);
        if (player) {
            player.spriteKey = heroKey;
            player.folder = folder;
            player.name = name;
            player.room = room;
            if (gender) player.gender = gender;
            if (appearance) player.appearance = { ...appearance };

            console.log(`[Server] Player ${id} identificado como: ${name} (${heroKey}, gender: ${player.gender}) na sala: ${room}`);
            return player;
        }
        return null;
    }

    /**
     * Atualiza a customização visual de um jogador diretamente.
     */
    updatePlayerAppearance(id: string, gender: Gender, appearance: PlayerAppearance): Player | null {
        const player = this.players.get(id);
        if (player) {
            player.gender = gender;
            player.appearance = { ...appearance };
            console.log(`[Server] Player ${id} atualizou aparência (${gender}) na sala: ${player.room}`);
            return player;
        }
        return null;
    }

    /**
     * Atualiza a sala (mapa) do jogador.
     */
    changePlayerRoom(id: string, newRoom: string): Player | null {
        const player = this.players.get(id);
        if (player) {
            player.room = newRoom;
            console.log(`[Server] Player ${id} mudou para a sala: ${newRoom}`);
            return player;
        }
        return null;
    }

    /**
     * Atualiza a posição e o estado da animação vindo do cliente
     */
    updateMovement(id: string, x: number, y: number, anim: string, flipX: boolean): void {
        if (!Number.isFinite(x) || !Number.isFinite(y) || typeof anim !== "string" || typeof flipX !== "boolean") {
            return;
        }

        const player = this.players.get(id);
        if (player) {
            player.x = x;
            player.y = y;
            player.anim = anim;
            player.flipX = flipX;
        }
    }

    removePlayer(id: string): void {
        this.players.delete(id);
        console.log(`[Server] Player removido: ${id}`);
    }

    /**
     * Aplica dano a um jogador e retorna seu HP atual.
     */
    damagePlayer(id: string, damage: number): number | null {
        const player = this.players.get(id);
        if (player && player.hp > 0 && Number.isFinite(damage) && damage > 0) {
            player.hp = Math.max(0, player.hp - damage);
            return player.hp;
        }
        return null;
    }

    restorePlayerHealth(id: string): void {
        const player = this.players.get(id);
        if (player) player.hp = player.maxHp;
    }

    getAllPlayers(): Record<string, Player> {
        const snapshot: Record<string, Player> = Object.create(null);
        for (const [id, player] of this.players) {
            snapshot[id] = {
                ...player,
                appearance: { ...player.appearance }
            };
        }
        return snapshot;
    }

    getPlayersInRoom(room: string): Record<string, Player> {
        const playersInRoom: Record<string, Player> = Object.create(null);
        for (const [id, player] of this.players) {
            if (player.room === room) {
                playersInRoom[id] = {
                    ...player,
                    appearance: { ...player.appearance }
                };
            }
        }
        return playersInRoom;
    }

    getPlayer(id: string): Player | undefined {
        return this.players.get(id);
    }
}
