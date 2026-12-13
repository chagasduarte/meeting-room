import { randomBytes, randomUUID } from "node:crypto";
import { PlayerManager } from "../managers/player.manager";
import { Gender, normalizeAppearance, Player, PlayerAppearance } from "../models/player";
import type { GameServer } from "./game.events";
import { BomberGame, BOMBER_ROOM, cellAt } from './bomberman.game';
import { ChessGame } from './chess.game';
import type { FootballState } from './game.events';

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

function parseGender(value: unknown, fallback: Gender = "male"): Gender {
    return value === "female" ? "female" : (value === "male" ? "male" : fallback);
}

// Keep game rooms separate from Socket.IO's private socket rooms.
const roomChannel = (room: string) => `game:${room}`;
const RECONNECT_GRACE_MS = 30_000;
// Damage is decided by the server; the client-supplied amount is only validated.
export const HIT_DAMAGE = 15;

interface PlayerSession {
    resumeToken: string;
    socketId?: string;
    visible: boolean;
    expiresAt?: number;
    expiration?: ReturnType<typeof setTimeout>;
}

export interface GameSocketApi {
    /** Returns the player's current room when playerId/resumeToken match an active session. */
    authorize(playerId: unknown, resumeToken: unknown): string | undefined;
}

export function setupGameSocket(io: GameServer): GameSocketApi {
    const playerManager = new PlayerManager();
    const sessions = new Map<string, PlayerSession>();
    const bomberGame = new BomberGame();
    const chessGame = new ChessGame();
    let footballState: FootballState = { x: 640, y: 400, vx: 0, vy: 0, scoreLeft: 0, scoreRight: 0, isGoalScored: false };
    const evacuations = new Map<string, () => void>();

    function broadcastBomberState() {
        io.to(roomChannel(BOMBER_ROOM)).emit('bomberState', bomberGame.snapshot());
    }

    function refreshChessSeats() {
        for (const player of Object.values(playerManager.getPlayersInRoom('chess'))) {
            if (joinedPlayer(player.id)) chessGame.enter(player.id);
        }
        io.to(roomChannel('chess')).emit('chessState', chessGame.snapshot());
    }

    function refreshFootballHost() {
        if (!footballState.hostId || !joinedPlayer(footballState.hostId)) {
            const next = Object.values(playerManager.getPlayersInRoom('football')).find(player => joinedPlayer(player.id));
            footballState = { ...footballState, hostId: next?.id };
        }
        io.to(roomChannel('football')).emit('footballState', footballState);
    }

    function detonate(id: string) {
        const cells = bomberGame.explode(id);
        if (!cells.length) return;
        io.to(roomChannel(BOMBER_ROOM)).emit('bomberExplosion', { cells });
        broadcastBomberState();
        const affected = new Set(cells.map(cell => `${cell.col}:${cell.row}`));
        for (const player of Object.values(playerManager.getPlayersInRoom(BOMBER_ROOM))) {
            const cell = cellAt(player.x, player.y);
            if (!affected.has(`${cell.col}:${cell.row}`)) continue;
            const socketId = sessions.get(player.id)?.socketId;
            if (socketId) evacuations.get(socketId)?.();
        }
    }

    function joinedPlayer(id: string | undefined): Player | undefined {
        if (!id) return undefined;
        const player = playerManager.getPlayer(id);
        const session = sessions.get(id);
        const peer = session?.socketId ? io.sockets.sockets.get(session.socketId) : undefined;
        return player?.room && session?.visible && peer?.connected && peer.rooms.has(roomChannel(player.room))
            ? player : undefined;
    }

    function roomPlayers(room: string): Record<string, Player> {
        const players = playerManager.getPlayersInRoom(room);
        for (const id of Object.keys(players)) {
            if (!joinedPlayer(id)) delete players[id];
        }
        return players;
    }

    function emitCurrentPlayers(target: { emit: any }, room: string) {
        const players = roomPlayers(room);
        target.emit("currentPlayers", players);
        target.emit("SYNC_PLAYERS", players);
    }

    function emitNewPlayer(target: { emit: any }, player: Player) {
        const payload = {
            ...player,
            appearance: { ...player.appearance }
        };
        target.emit("newPlayer", payload);
        target.emit("PLAYER_SPAWNED", payload);
        target.emit("new_player_joined", payload);
    }

    io.on("connection", (socket) => {
        let playerId: string | undefined;
        let roomTransition = Promise.resolve();
        let transitionVersion = 0;

        function ownedSession() {
            const session = playerId ? sessions.get(playerId) : undefined;
            return session?.socketId === socket.id ? session : undefined;
        }

        function ownPlayer() {
            return playerId && ownedSession() ? playerManager.getPlayer(playerId) : undefined;
        }

        function transitionFailed(error: unknown) {
            console.error("Falha ao atualizar sala do jogador", error);
            socket.disconnect(true);
        }

        // Leave/disconnect invalidate work queued by the previous membership.
        function queueRoomTransition(action: () => Promise<void>) {
            const version = transitionVersion;
            roomTransition = roomTransition.then(async () => {
                if (socket.connected && version === transitionVersion) await action();
            }).catch(transitionFailed);
        }

        evacuations.set(socket.id, () => queueRoomTransition(async () => {
            const player = joinedPlayer(playerId);
            const session = ownedSession();
            if (!player || !session || player.room !== BOMBER_ROOM) return;
            playerManager.restorePlayerHealth(player.id);
            playerManager.updateMovement(player.id, 448, 320, '', false);
            // The server moves the player first, so reconnecting cannot revive them in the arena.
            if (!await enterRoom('main') || ownedSession() !== session) return;
            session.visible = true;
            socket.emit('bomberEliminated');
            emitNewPlayer(socket.to(roomChannel('main')), player);
            syncPlayers();
        }));

        function peerInRoom(id: unknown) {
            if (!isNonEmptyString(id) || id === playerId) return undefined;
            const player = joinedPlayer(playerId);
            const target = joinedPlayer(id);
            return player && target && target.room === player.room ? target : undefined;
        }

        async function enterRoom(room: string): Promise<boolean> {
            const player = ownPlayer();
            const session = ownedSession();
            if (!player || !session) return false;
            const stillOwned = () => socket.connected && ownPlayer() === player && ownedSession() === session;
            if (player.room === room && socket.rooms.has(roomChannel(room))) return true;

            await socket.join(roomChannel(room));
            if (!stillOwned()) {
                await socket.leave(roomChannel(room));
                return false;
            }
            const oldRoom = player.room;
            if (oldRoom && oldRoom !== room) await socket.leave(roomChannel(oldRoom));
            if (!stillOwned()) {
                await socket.leave(roomChannel(room));
                return false;
            }
            playerManager.changePlayerRoom(player.id, room);
            if (oldRoom === 'chess' && oldRoom !== room) {
                chessGame.leave(player.id);
                refreshChessSeats();
            }
            if (oldRoom === 'football' && oldRoom !== room) refreshFootballHost();
            if (oldRoom && oldRoom !== room && session.visible) {
                socket.to(roomChannel(oldRoom)).emit("playerDisconnected", player.id);
                session.visible = false;
            }
            return true;
        }

        function syncPlayers() {
            const player = joinedPlayer(playerId);
            const players = player ? roomPlayers(player.room) : {};
            socket.emit("currentPlayers", players);
            socket.emit("SYNC_PLAYERS", players);
        }

        socket.on("playerReady", () => {
            queueRoomTransition(async () => syncPlayers());
        });

        const handleJoin = (data: unknown) => {
            if (!isObject(data) || !isNonEmptyString(data.room) || !isNonEmptyString(data.heroKey)
                || !isNonEmptyString(data.folder) || !isNonEmptyString(data.name)
                || (data.playerId !== undefined && !isNonEmptyString(data.playerId))
                || (data.resumeToken !== undefined && !isNonEmptyString(data.resumeToken))) {
                socket.emit("joinRejected", { reason: "invalid_payload" });
                return;
            }

            queueRoomTransition(async () => {
                let session = ownedSession();
                let resuming = false;
                if (session) {
                    if ((data.playerId !== undefined && data.playerId !== playerId)
                        || (data.resumeToken !== undefined && data.resumeToken !== session.resumeToken)) {
                        socket.emit("joinRejected", { reason: "invalid_session" });
                        return;
                    }
                    // Retries of the same resume request must preserve the saved state too.
                    resuming = data.playerId !== undefined && data.resumeToken !== undefined;
                } else if (data.playerId !== undefined) {
                    session = sessions.get(data.playerId as string);
                    if (!session || data.resumeToken !== session.resumeToken
                        || (session.expiresAt !== undefined && Date.now() >= session.expiresAt)) {
                        socket.emit("joinRejected", { reason: "invalid_session" });
                        return;
                    }
                    resuming = true;
                    clearTimeout(session.expiration);
                    session.expiration = undefined;
                    session.expiresAt = undefined;
                    const previousSocket = session.socketId ? io.sockets.sockets.get(session.socketId) : undefined;
                    playerId = data.playerId as string;
                    // Transfer ownership first: the old disconnect must not delete this session.
                    session.socketId = socket.id;
                    previousSocket?.disconnect(true);
                } else {
                    if (data.resumeToken !== undefined) {
                        socket.emit("joinRejected", { reason: "invalid_session" });
                        return;
                    }
                    playerId = randomUUID();
                    session = { socketId: socket.id, resumeToken: randomBytes(32).toString("hex"), visible: false };
                    sessions.set(playerId, session);
                    playerManager.addPlayer(playerId);
                }

                const previous = ownPlayer();
                if (!previous) return;
                // Resume restores the saved room/profile; subsequent normal joins can change them.
                const room = resuming && previous.room ? previous.room : (data.room as string);
                const alreadyInRoom = session.visible && previous.room === room;

                const customObj = isObject(data.customization) ? data.customization : undefined;
                const genderVal = data.gender || customObj?.gender;
                const gender: Gender = genderVal === "female" ? "female" : (genderVal === "male" ? "male" : (resuming ? previous.gender : "male"));

                const hasCustomizationInput = Boolean(
                    data.appearance !== undefined ||
                    customObj?.layers !== undefined ||
                    customObj?.appearance !== undefined ||
                    data.gender !== undefined ||
                    customObj?.gender !== undefined
                );

                const rawApp = data.appearance || customObj?.layers || customObj?.appearance;
                const appearance: PlayerAppearance = hasCustomizationInput
                    ? normalizeAppearance(rawApp, gender)
                    : (resuming ? previous.appearance : normalizeAppearance(undefined, gender));

                const appearanceChanged = previous.gender !== gender
                    || JSON.stringify(previous.appearance) !== JSON.stringify(appearance);

                const profileChanged = previous.spriteKey !== data.heroKey
                    || previous.folder !== data.folder || previous.name !== data.name
                    || appearanceChanged;

                if (!await enterRoom(room) || ownedSession() !== session) return;

                const player = resuming
                    ? (appearanceChanged ? playerManager.updatePlayerAppearance(previous.id, gender, appearance) : ownPlayer())
                    : playerManager.updatePlayerSkin(
                        previous.id,
                        data.heroKey as string,
                        data.folder as string,
                        data.name as string,
                        room,
                        gender,
                        appearance
                    );
                if (!player) return;
                session.visible = true;

                socket.emit("confirmJoin", {
                    id: player.id,
                    playerId: player.id,
                    resumeToken: session.resumeToken,
                    name: player.name,
                    heroKey: player.spriteKey,
                    folder: player.folder,
                    room: player.room,
                    gender: player.gender,
                    appearance: { ...player.appearance }
                });

                if (resuming) {
                    // A snapshot replaces the same stable ID, including during an active takeover.
                    emitCurrentPlayers(io.to(roomChannel(player.room)), player.room);
                } else {
                    if (!alreadyInRoom) {
                        emitNewPlayer(socket.to(roomChannel(player.room)), player);
                    } else if (profileChanged) {
                        emitCurrentPlayers(socket.to(roomChannel(player.room)), player.room);
                    }
                    syncPlayers();
                }
                if (player.room === BOMBER_ROOM) socket.emit('bomberState', bomberGame.snapshot());
                if (player.room === 'chess') refreshChessSeats();
                if (player.room === 'football') refreshFootballHost();
            });
        };

        socket.on("playerJoinRequest", handleJoin);
        socket.on("PLAYER_JOIN", handleJoin);

        const handleUpdateAppearance = (data: unknown) => {
            if (!isObject(data)) return;
            queueRoomTransition(async () => {
                const player = joinedPlayer(playerId);
                const session = ownedSession();
                if (!player || !session || !player.room) return;

                const customObj = isObject(data.customization) ? data.customization : undefined;
                const genderVal = data.gender || customObj?.gender || player.gender;
                const gender = parseGender(genderVal, player.gender);

                const rawApp = data.appearance || customObj?.layers || customObj?.appearance || data;
                const appearance = normalizeAppearance(rawApp, gender);

                playerManager.updatePlayerAppearance(player.id, gender, appearance);

                const payload = {
                    playerId: player.id,
                    id: player.id,
                    gender: player.gender,
                    appearance: { ...player.appearance }
                };

                io.to(roomChannel(player.room)).emit("playerAppearanceUpdated", payload);
                io.to(roomChannel(player.room)).emit("UPDATE_APPEARANCE", payload);
                emitCurrentPlayers(io.to(roomChannel(player.room)), player.room);
            });
        };

        socket.on("updateAppearance", handleUpdateAppearance);
        socket.on("UPDATE_APPEARANCE", handleUpdateAppearance);

        socket.on("playerLeave", () => {
            transitionVersion++;
            const player = ownPlayer();
            const session = ownedSession();
            playerId = undefined;
            if (!player || !session) return;
            clearTimeout(session.expiration);
            session.socketId = undefined;
            sessions.delete(player.id);
            playerManager.removePlayer(player.id);
            if (player.room === 'chess') { chessGame.leave(player.id); refreshChessSeats(); }
            if (player.room === 'football') refreshFootballHost();
            if (player.room && session.visible) {
                socket.to(roomChannel(player.room)).emit("playerDisconnected", player.id);
            }
            // Serialize cleanup before another join on this connection; repeated leaves are harmless.
            roomTransition = roomTransition.then(async () => {
                if (player.room) await socket.leave(roomChannel(player.room));
                if (socket.connected) socket.emit("confirmLeave", { playerId: player.id });
            }).catch(transitionFailed);
        });

        socket.on("changeMap", (room) => {
            if (!isNonEmptyString(room)) return;
            queueRoomTransition(async () => {
                const player = joinedPlayer(playerId);
                const session = ownedSession();
                if (!player || !session) return;
                const alreadyInRoom = player.room === room;
                if (!await enterRoom(room) || ownedSession() !== session) return;
                session.visible = true;
                if (!alreadyInRoom) emitNewPlayer(socket.to(roomChannel(room)), player);
                syncPlayers();
                if (room === BOMBER_ROOM) socket.emit('bomberState', bomberGame.snapshot());
                if (room === 'chess') refreshChessSeats();
                if (room === 'football') refreshFootballHost();
            });
        });

        socket.on("playerMovement", (data) => {
            const player = joinedPlayer(playerId);
            if (!player || !ownedSession() || !isObject(data) || !Number.isFinite(data.x) || !Number.isFinite(data.y)
                || typeof data.anim !== "string"
                || (typeof data.flipX !== "boolean" && typeof data.direction !== "string")) return;
            const flipX = typeof data.flipX === "boolean"
                ? data.flipX
                : data.direction === "left";
            playerManager.updateMovement(player.id, data.x, data.y, data.anim, flipX);
            const movement = {
                id: player.id, playerId: player.playerId,
                x: player.x, y: player.y, anim: player.anim, flipX: player.flipX,
                ...(typeof data.direction === "string" ? { direction: data.direction } : {})
            };
            socket.to(roomChannel(player.room)).emit("playerMoved", movement);
        });

        socket.on('bomberRequestState', () => {
            const player = joinedPlayer(playerId);
            if (player?.room === BOMBER_ROOM && ownedSession()) socket.emit('bomberState', bomberGame.snapshot());
        });

        socket.on('bomberPlaceBomb', () => {
            const player = joinedPlayer(playerId);
            if (player?.room !== BOMBER_ROOM || !ownedSession()) return;
            const bomb = bomberGame.place(player.id, player.x, player.y);
            if (!bomb) return;
            broadcastBomberState();
            const timer = setTimeout(() => detonate(bomb.id), bomb.explodesAt - Date.now());
            timer.unref();
        });

        socket.on('chessRequestState', () => {
            if (joinedPlayer(playerId)?.room === 'chess' && ownedSession()) socket.emit('chessState', chessGame.snapshot());
        });

        socket.on('chessMove', (data) => {
            if (joinedPlayer(playerId)?.room !== 'chess' || !ownedSession() || !isObject(data)
                || !isObject(data.from) || !isObject(data.to)) return;
            if (chessGame.move(playerId!, data.from as { row: number; col: number }, data.to as { row: number; col: number })) {
                io.to(roomChannel('chess')).emit('chessState', chessGame.snapshot());
            }
        });

        socket.on('chessReset', () => {
            if (joinedPlayer(playerId)?.room !== 'chess' || !ownedSession() || !chessGame.hasSeat(playerId!)) return;
            chessGame.reset();
            io.to(roomChannel('chess')).emit('chessState', chessGame.snapshot());
        });

        socket.on('footballRequestState', () => {
            if (joinedPlayer(playerId)?.room === 'football' && ownedSession()) socket.emit('footballState', footballState);
        });

        socket.on('footballBallState', (data) => {
            if (joinedPlayer(playerId)?.room !== 'football' || !ownedSession() || footballState.hostId !== playerId
                || !isObject(data)) return;
            const { x, y, vx, vy, scoreLeft, scoreRight, isGoalScored } = data;
            if (![x, y, vx, vy, scoreLeft, scoreRight].every(Number.isFinite)
                || x < 40 || x > 1240 || y < 110 || y > 690
                || Math.abs(vx) > 600 || Math.abs(vy) > 600
                || !Number.isInteger(scoreLeft) || !Number.isInteger(scoreRight)
                || scoreLeft < 0 || scoreRight < 0 || typeof isGoalScored !== 'boolean') return;
            footballState = { x, y, vx, vy, scoreLeft, scoreRight, isGoalScored, hostId: playerId };
            socket.to(roomChannel('football')).emit('footballState', footballState);
        });

        socket.on("playerHitRequest", (data) => {
            if (!isObject(data) || !Number.isFinite(data.damage) || data.damage <= 0) return;
            const player = joinedPlayer(playerId);
            const target = peerInRoom(data.targetId);
            if (!player || !ownedSession() || player.hp <= 0 || !target || target.hp <= 0) return;
            const currentHp = playerManager.damagePlayer(target.id, HIT_DAMAGE);
            if (currentHp === null) return;
            io.to(roomChannel(player.room)).emit("playerDamaged", {
                targetId: target.id, damage: HIT_DAMAGE, currentHp
            });
        });

        socket.on("voice-signal", (data) => {
            if (!isObject(data) || !ownedSession() || !peerInRoom(data.to) || data.signal === undefined) return;
            socket.to(sessions.get(data.to)!.socketId!).emit("voice-signal", { from: playerId!, signal: data.signal });
        });

        socket.on("voiceOffer", (data) => {
            if (!isObject(data) || !ownedSession() || !peerInRoom(data.targetId) || data.offer === undefined) return;
            socket.to(sessions.get(data.targetId)!.socketId!).emit("voiceOffer", { fromId: playerId!, offer: data.offer });
        });

        socket.on("voiceAnswer", (data) => {
            if (!isObject(data) || !ownedSession() || !peerInRoom(data.targetId) || data.answer === undefined) return;
            socket.to(sessions.get(data.targetId)!.socketId!).emit("voiceAnswer", { fromId: playerId!, answer: data.answer });
        });

        socket.on("voiceIceCandidate", (data) => {
            if (!isObject(data) || !ownedSession() || !peerInRoom(data.targetId) || data.candidate === undefined) return;
            socket.to(sessions.get(data.targetId)!.socketId!).emit("voiceIceCandidate", { fromId: playerId!, candidate: data.candidate });
        });

        socket.on("request_screen_share", (data) => {
            const player = joinedPlayer(playerId);
            if (!player || !ownedSession() || !isObject(data) || data.roomId !== player.room) return;
            socket.to(roomChannel(player.room)).emit("notify_screen_share", {
                userId: player.id, userName: player.name
            });
        });

        socket.on("disconnect", () => {
            evacuations.delete(socket.id);
            transitionVersion++;
            const player = ownPlayer();
            const session = ownedSession();
            playerId = undefined;
            if (player && session) {
                session.socketId = undefined;
                if (player.room && session.visible) {
                    io.to(roomChannel(player.room)).emit("playerDisconnected", player.id);
                }
                session.visible = false;
                if (player.room === 'chess') { chessGame.leave(player.id); refreshChessSeats(); }
                if (player.room === 'football') refreshFootballHost();
                session.expiresAt = Date.now() + RECONNECT_GRACE_MS;
                session.expiration = setTimeout(() => {
                    if (sessions.get(player.id) === session && !session.socketId) {
                        sessions.delete(player.id);
                        playerManager.removePlayer(player.id);
                    }
                }, RECONNECT_GRACE_MS);
                session.expiration.unref();
            }
            socket.removeAllListeners();
        });
    });

    return {
        authorize(id, token) {
            if (!isNonEmptyString(id) || !isNonEmptyString(token)) return undefined;
            const session = sessions.get(id);
            const room = playerManager.getPlayer(id)?.room;
            return session && room && session.resumeToken === token ? room : undefined;
        }
    };
}
