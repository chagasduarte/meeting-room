const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { setupGameSocket } = require("../dist/socket/game.socket");
const { PlayerManager } = require("../dist/managers/player.manager");
const { normalizeAppearance, createDefaultAppearance, BODY_PART_KEYS } = require("../dist/models/player");

const flush = () => new Promise(setImmediate);
const pid = (socket) => socket.session.playerId;
const ids = (...sockets) => sockets.map(pid).sort();

class FakeSocket extends EventEmitter {
    constructor(io, id) {
        super();
        Object.assign(this, { io, id, data: {}, connected: true, rooms: new Set([id]), events: [] });
    }
    emit(event, payload) { this.events.push({ event, payload: structuredClone(payload) }); }
    receive(event, payload) { return super.emit(event, payload); }
    to(room) { return this.io.target(room, this.id); }
    join(room) { this.rooms.add(room); }
    leave(room) { this.rooms.delete(room); }
    disconnect() {
        this.connected = false;
        this.rooms.clear();
        this.io.sockets.sockets.delete(this.id);
        this.receive("disconnect", "client namespace disconnect");
    }
    sent(event) { return this.events.filter((entry) => entry.event === event).map((entry) => entry.payload); }
}

class FakeIO extends EventEmitter {
    constructor() { super(); this.sockets = { sockets: new Map() }; }
    connect(id) {
        const socket = new FakeSocket(this, id);
        this.sockets.sockets.set(id, socket);
        this.emit("connection", socket);
        return socket;
    }
    target(room, excluded) {
        return {
            emit: (event, payload) => {
                for (const socket of this.sockets.sockets.values()) {
                    if (socket.id !== excluded && socket.rooms.has(room)) socket.emit(event, payload);
                }
            }
        };
    }
    to(room) { return this.target(room); }
}

function createServer(...ids) {
    const io = new FakeIO();
    setupGameSocket(io);
    return ids.map((id) => io.connect(id));
}

async function join(socket, room, name, customization = {}, session = {}) {
    socket.receive("playerJoinRequest", {
        room,
        name,
        heroKey: "heroi1",
        folder: "heroi/heroi1",
        ...customization,
        ...session
    });
    await flush();
    socket.session = socket.sent("confirmJoin").at(-1);
    return socket.session;
}

test("normalizeAppearance and createDefaultAppearance produce standard BodyPartKey mappings", () => {
    const maleDefault = createDefaultAppearance("male");
    assert.equal(maleDefault.base, "malebase");
    assert.equal(maleDefault.torso, null);
    assert.deepEqual(Object.keys(maleDefault).sort(), [...BODY_PART_KEYS].sort());

    const femaleDefault = createDefaultAppearance("female");
    assert.equal(femaleDefault.base, "femalebase");
    assert.equal(femaleDefault.hair, null);

    // Normalize partial input with aliases
    const normalized = normalizeAppearance({
        base: "femalebase",
        hair: "hair_red",
        shirt: "shirts_black",
        pants: "pants_charcoal",
        shoes: "shoes_boots"
    }, "female");

    assert.equal(normalized.base, "femalebase");
    assert.equal(normalized.hair, "hair_red");
    assert.equal(normalized.torso, "shirts_black");
    assert.equal(normalized.legs, "pants_charcoal");
    assert.equal(normalized.shoes, "shoes_boots");
    assert.equal(normalized.feet, "shoes_boots"); // alias synched
    assert.equal(normalized.head, null);
    assert.equal(normalized.eyes, null);
});

test("PlayerManager initializes with appearance and provides isolated mutation snapshots", () => {
    const manager = new PlayerManager();
    const player = manager.addPlayer("p1");
    assert.equal(player.gender, "male");
    assert.equal(player.appearance.base, "malebase");

    manager.updatePlayerSkin("p1", "heroi1", "heroi/heroi1", "Hero", "room1", "female", {
        base: "femalebase",
        head: null,
        eyes: null,
        hair: "hair_blonde",
        torso: "shirts_black",
        legs: "pants_charcoal",
        feet: "shoes_black",
        shoes: "shoes_black"
    });

    const stored = manager.getPlayer("p1");
    assert.equal(stored.gender, "female");
    assert.equal(stored.appearance.hair, "hair_blonde");

    const snapshot = manager.getPlayersInRoom("room1")["p1"];
    snapshot.appearance.hair = "MUTATED";
    assert.equal(manager.getPlayer("p1").appearance.hair, "hair_blonde"); // Stored is not affected

    manager.updatePlayerAppearance("p1", "male", createDefaultAppearance("male"));
    assert.equal(manager.getPlayer("p1").gender, "male");
    assert.equal(manager.getPlayer("p1").appearance.base, "malebase");
});

test("Socket join delivers full gender and appearance in confirmJoin and broadcasts newPlayer to room peers", async () => {
    const [p1, p2] = createServer("p1", "p2");

    const p1Custom = {
        gender: "male",
        appearance: {
            base: "malebase",
            head: null,
            eyes: null,
            hair: "hair_brown",
            torso: "shirts_blue",
            legs: "pants_jeans",
            feet: "shoes_brown",
            shoes: "shoes_brown"
        }
    };

    const confirm1 = await join(p1, "roomA", "PlayerOne", p1Custom);
    assert.equal(confirm1.gender, "male");
    assert.deepEqual(confirm1.appearance, p1Custom.appearance);

    p1.events = [];

    const p2Custom = {
        gender: "female",
        appearance: {
            base: "femalebase",
            head: null,
            eyes: null,
            hair: "hair_red",
            torso: "shirts_black",
            legs: "pants_charcoal",
            feet: "shoes_black",
            shoes: "shoes_black"
        }
    };

    const confirm2 = await join(p2, "roomA", "PlayerTwo", p2Custom);
    assert.equal(confirm2.gender, "female");
    assert.deepEqual(confirm2.appearance, p2Custom.appearance);

    // Player 1 receives notification of Player 2 spawning with complete modular appearance
    const newPlayerEvents = p1.sent("newPlayer");
    assert.equal(newPlayerEvents.length, 1);
    const spawnedP2 = newPlayerEvents[0];
    assert.equal(spawnedP2.id, pid(p2));
    assert.equal(spawnedP2.gender, "female");
    assert.deepEqual(spawnedP2.appearance, p2Custom.appearance);

    // PLAYER_SPAWNED is also emitted as an alias
    const spawnedAlias = p1.sent("PLAYER_SPAWNED");
    assert.equal(spawnedAlias.length, 1);
    assert.equal(spawnedAlias[0].gender, "female");
    assert.deepEqual(spawnedAlias[0].appearance, p2Custom.appearance);

    // When Player 2 calls playerReady, it receives snapshot with Player 1's appearance
    p2.receive("playerReady");
    await flush();

    const currentPlayers = p2.sent("currentPlayers").at(-1);
    assert.ok(currentPlayers[pid(p1)]);
    assert.equal(currentPlayers[pid(p1)].gender, "male");
    assert.deepEqual(currentPlayers[pid(p1)].appearance, p1Custom.appearance);

    // SYNC_PLAYERS alias is also received
    const syncPlayers = p2.sent("SYNC_PLAYERS").at(-1);
    assert.deepEqual(syncPlayers, currentPlayers);
});

test("updateAppearance event updates session in memory and broadcasts to all room peers", async () => {
    const [p1, p2] = createServer("p1", "p2");
    await join(p1, "roomX", "Alice", { gender: "female" });
    await join(p2, "roomX", "Bob", { gender: "male" });

    p2.events = [];

    const newAppearance = {
        base: "femalebase",
        head: null,
        eyes: null,
        hair: "hair_green",
        torso: "shirts_leather",
        legs: "pants_black",
        feet: "shoes_boots",
        shoes: "shoes_boots"
    };

    p1.receive("updateAppearance", {
        gender: "female",
        appearance: newAppearance
    });
    await flush();

    // Peer receives playerAppearanceUpdated with new gender and appearance
    const updates = p2.sent("playerAppearanceUpdated");
    assert.equal(updates.length, 1);
    assert.equal(updates[0].playerId, pid(p1));
    assert.equal(updates[0].gender, "female");
    assert.deepEqual(updates[0].appearance, newAppearance);

    // And UPDATE_APPEARANCE alias
    const aliasUpdates = p2.sent("UPDATE_APPEARANCE");
    assert.equal(aliasUpdates.length, 1);
    assert.deepEqual(aliasUpdates[0].appearance, newAppearance);

    // And currentPlayers snapshot has the update
    const current = p2.sent("currentPlayers").at(-1);
    assert.deepEqual(current[pid(p1)].appearance, newAppearance);
});

test("customization is preserved across disconnect and session resume", async () => {
    const [p1, observer] = createServer("p1", "observer");
    await join(observer, "lobby", "Observer");

    const custom = {
        gender: "female",
        appearance: {
            base: "femalebase",
            head: null,
            eyes: null,
            hair: "hair_purple",
            torso: "shirts_white",
            legs: "pants_brown",
            feet: "shoes_boots",
            shoes: "shoes_boots"
        }
    };

    await join(p1, "lobby", "CustomHero", custom);
    p1.disconnect();
    await flush();

    const resumedSocket = observer.io.connect("p1-resumed");
    await join(resumedSocket, "lobby", "CustomHero", {}, {
        playerId: pid(p1),
        resumeToken: p1.session.resumeToken
    });

    resumedSocket.receive("playerReady");
    await flush();

    const snapshot = resumedSocket.sent("currentPlayers").at(-1);
    assert.ok(snapshot[pid(p1)]);
    assert.equal(snapshot[pid(p1)].gender, "female");
    assert.deepEqual(snapshot[pid(p1)].appearance, custom.appearance);
});
