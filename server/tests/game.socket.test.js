const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { setupGameSocket } = require("../dist/socket/game.socket");
const { PlayerManager } = require("../dist/managers/player.manager");

const flush = () => new Promise(setImmediate);
const profile = (room, name = "Hero") => ({ room, name, heroKey: "hero", folder: "heroes" });
const pid = (socket) => socket.session.playerId;
const ids = (...sockets) => sockets.map(pid).sort();
const credentials = (socket) => ({ playerId: pid(socket), resumeToken: socket.session.resumeToken });

class FakeSocket extends EventEmitter {
    constructor(io, id) {
        super();
        Object.assign(this, { io, id, data: {}, connected: true, rooms: new Set([id]), events: [] });
    }
    emit(event, payload) { this.events.push({ event, payload: structuredClone(payload) }); }
    receive(event, payload) { return super.emit(event, payload); }
    to(room) { return this.io.target(room, this.id); }
    join(room) {
        const gate = this.nextJoin;
        this.nextJoin = undefined;
        if (gate) return gate.then(() => this.rooms.add(room));
        this.rooms.add(room);
    }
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
        return { emit: (event, payload) => {
            for (const socket of this.sockets.sockets.values()) {
                if (socket.id !== excluded && socket.rooms.has(room)) socket.emit(event, payload);
            }
        } };
    }
    to(room) { return this.target(room); }
}

function server(...ids) {
    const io = new FakeIO();
    setupGameSocket(io);
    return ids.map((id) => io.connect(id));
}
async function join(socket, room, name, session = {}) {
    socket.receive("playerJoinRequest", { ...profile(room, name), ...session });
    await flush();
    socket.session = socket.sent("confirmJoin").at(-1);
    return socket.session;
}
async function snapshot(socket) {
    socket.receive("playerReady");
    await flush();
    return socket.sent("currentPlayers").at(-1);
}

test("PlayerManager keeps joins idempotent and snapshots isolated, including prototype keys", () => {
    const manager = new PlayerManager();
    const player = manager.addPlayer("__proto__");
    assert.equal(player.playerId, player.id);
    manager.changePlayerRoom(player.id, "room");
    manager.updateMovement(player.id, 12, 34, "walk", true);
    assert.equal(manager.addPlayer(player.id), player);
    const all = manager.getAllPlayers();
    const room = manager.getPlayersInRoom("room");
    all.__proto__.x = 999;
    room.__proto__.hp = 0;
    delete all.__proto__;
    assert.equal(player.x, 12);
    assert.equal(player.hp, 100);
    for (const damage of [NaN, Infinity, -1, 0]) assert.equal(manager.damagePlayer(player.id, damage), null);
    assert.equal(manager.damagePlayer(player.id, 500), 0);
    assert.equal(manager.damagePlayer(player.id, 1), null);
    manager.removePlayer(player.id);
    assert.equal(manager.getPlayer(player.id), undefined);
    assert.deepEqual(Object.keys(manager.getAllPlayers()), []);
});

test("repeated joins and same-map changes synchronize without duplicate announcements", async () => {
    const [a, b] = server("a", "b");
    await join(a, "room");
    await join(b, "room");
    a.events = [];
    b.events = [];
    b.receive("playerJoinRequest", profile("room"));
    b.receive("playerJoinRequest", profile("room"));
    b.receive("changeMap", "room");
    await flush();
    assert.equal(b.sent("confirmJoin").length, 2);
    assert.equal(b.sent("currentPlayers").length, 3);
    assert.deepEqual(Object.keys(b.sent("currentPlayers").at(-1)).sort(), ids(a, b));
    assert.equal(a.sent("newPlayer").length, 0);
    assert.equal(a.sent("playerDisconnected").length, 0);
    await join(b, "room", "Updated");
    assert.equal(a.sent("currentPlayers").at(-1)[pid(b)].name, "Updated");
});

test("map changes and join-based transfers leave the old room and scope snapshots", async () => {
    const [a, b, c] = server("a", "b", "c");
    await join(a, "old");
    await join(b, "old");
    await join(c, "new");
    a.events = [];
    c.events = [];
    b.receive("changeMap", "new");
    await flush();
    assert.deepEqual(a.sent("playerDisconnected"), [pid(b)]);
    assert.deepEqual(c.sent("newPlayer").map((player) => player.id), [pid(b)]);
    assert.deepEqual([...b.rooms].sort(), ["b", "game:new"]);
    assert.deepEqual(Object.keys(await snapshot(a)), ids(a));
    assert.deepEqual(Object.keys(await snapshot(b)).sort(), ids(b, c));
    await join(b, "old");
    assert.deepEqual(c.sent("playerDisconnected"), [pid(b)]);
    assert.deepEqual(Object.keys(await snapshot(c)), ids(c));
    for (const invalid of [null, {}, "", " "]) b.receive("changeMap", invalid);
    b.receive("playerJoinRequest", null);
    b.receive("playerJoinRequest", profile(" "));
    await flush();
    assert.deepEqual(Object.keys(await snapshot(b)).sort(), ids(a, b));
    assert.deepEqual(b.sent("joinRejected"), [{ reason: "invalid_payload" }, { reason: "invalid_payload" }]);
});

test("Bomberman explosion returns affected players to main with restored health", async () => {
    const [a, b] = server('bomber-a', 'bomber-b');
    await join(a, 'bomberman');
    await join(b, 'bomberman');
    a.receive('playerMovement', { x: 416, y: 480, anim: '', direction: 'down' });
    b.receive('playerMovement', { x: 480, y: 480, anim: '', direction: 'down' });
    a.receive('bomberPlaceBomb');
    assert.equal(a.sent('bomberState').at(-1).bombs.length, 1);
    assert.equal(b.sent('bomberState').at(-1).bombs.length, 1);
    await new Promise(resolve => setTimeout(resolve, 2100));
    await flush();
    assert.equal(a.sent('bomberEliminated').length, 1);
    assert.equal(b.sent('bomberEliminated').length, 1);
    const mainPlayers = await snapshot(a);
    assert.deepEqual(Object.keys(mainPlayers).sort(), ids(a, b));
    assert.equal(mainPlayers[pid(a)].hp, 100);
    assert.equal(mainPlayers[pid(b)].hp, 100);
});

test('chess moves and football ball positions are broadcast only within their rooms', async () => {
    const [a, b, c] = server('chess-a', 'chess-b', 'football-c');
    await join(a, 'chess');
    await join(b, 'chess');
    await join(c, 'football');
    a.receive('chessMove', { from: { row: 6, col: 4 }, to: { row: 4, col: 4 } });
    assert.equal(b.sent('chessState').at(-1).board[4][4].type, 'P');
    assert.equal(c.sent('chessState').length, 0);
    b.receive('chessMove', { from: { row: 1, col: 4 }, to: { row: 3, col: 4 } });
    assert.equal(a.sent('chessState').at(-1).currentTurn, 'white');
    const d = c.io.connect('football-d');
    await join(d, 'football');
    c.receive('footballBallState', { x: 700, y: 400, vx: 200, vy: 0, scoreLeft: 0, scoreRight: 0, isGoalScored: false });
    assert.equal(d.sent('footballState').at(-1).x, 700);
    assert.equal(a.sent('footballState').length, 0);
    d.receive('footballBallState', { x: 900, y: 400, vx: 200, vy: 0, scoreLeft: 0, scoreRight: 0, isGoalScored: false });
    assert.equal(c.sent('footballState').at(-1).x, 640);
});

test("disconnect clears state and listeners while pending transitions cannot recreate a player", async () => {
    const [a, b, c] = server("a", "b", "c");
    await join(a, "old");
    await join(b, "old");
    await join(c, "new");
    let release;
    b.nextJoin = new Promise((resolve) => { release = resolve; });
    b.receive("changeMap", "new");
    b.receive("playerJoinRequest", profile("new"));
    await flush();
    b.disconnect();
    release();
    await flush();
    assert.deepEqual(a.sent("playerDisconnected"), [pid(b)]);
    assert.deepEqual(Object.keys(await snapshot(a)), ids(a));
    assert.deepEqual(Object.keys(await snapshot(c)), ids(c));
    assert.equal(c.sent("newPlayer").length, 0);
    assert.equal(b.rooms.size, 0);
    assert.deepEqual(b.eventNames(), []);
    const replacement = a.io.connect("replacement");
    await join(replacement, "old", undefined, credentials(b));
    assert.equal(pid(replacement), pid(b));
    assert.deepEqual(Object.keys(await snapshot(a)).sort(), ids(a, b));
});

test("damage requires live participants in the same room and a finite positive amount", async () => {
    const [a, b, c, unjoined] = server("a", "b", "c", "unjoined");
    await join(a, "one");
    await join(b, "one");
    await join(c, "two");
    for (const damage of [NaN, Infinity, -Infinity, 0, -10, "10"]) {
        a.receive("playerHitRequest", { targetId: pid(b), damage });
    }
    for (const targetId of [pid(a), pid(c), "unjoined", "missing", "__proto__"]) {
        a.receive("playerHitRequest", { targetId, damage: 10 });
    }
    unjoined.receive("playerHitRequest", { targetId: pid(b), damage: 10 });
    a.receive("playerHitRequest", null);
    assert.equal(a.sent("playerDamaged").length, 0);
    a.receive("playerHitRequest", { targetId: pid(b), damage: 30 });
    assert.deepEqual(b.sent("playerDamaged"), [{ targetId: pid(b), damage: 15, currentHp: 85 }]);
    // The server ignores the client-supplied amount: a huge value still deals the fixed hit.
    b.receive("playerHitRequest", { targetId: pid(a), damage: 500 });
    assert.equal(a.sent("playerDamaged").at(-1).damage, 15);
    assert.equal(a.sent("playerDamaged").at(-1).currentHp, 85);
    for (let i = 0; i < 6; i++) b.receive("playerHitRequest", { targetId: pid(a), damage: 1 });
    assert.equal(a.sent("playerDamaged").at(-1).currentHp, 0);
    const hits = a.sent("playerDamaged").length;
    a.receive("playerHitRequest", { targetId: pid(b), damage: 10 });
    assert.equal(a.sent("playerDamaged").length, hits);
    assert.equal(c.sent("playerDamaged").length, 0);
});

test("movement uses authenticated player identity, rejects invalid values and stays inside the room", async () => {
    const [a, b, c] = server("a", "b", "c");
    await join(a, "one");
    await join(b, "one");
    await join(c, "two");
    const movement = { x: 10, y: 20, anim: "walk", flipX: false };
    a.receive("playerMovement", { ...movement, id: pid(b) });
    assert.deepEqual(b.sent("playerMoved"), [{ ...movement, id: pid(a), playerId: pid(a) }]);
    for (const invalid of [null, { x: NaN }, { y: Infinity }, { x: "10" }, { anim: 1 }, { flipX: "false" }]) {
        a.receive("playerMovement", invalid === null ? null : { ...movement, ...invalid });
    }
    assert.equal(b.sent("playerMoved").length, 1);
    assert.equal(c.sent("playerMoved").length, 0);
    const players = await snapshot(b);
    assert.equal(players[pid(a)].x, 10);
    assert.equal(players[pid(b)].x, 400);
});

test("voice is private even when a room matches a socket ID, and sharing uses server identity", async () => {
    const [a, b, spectator, outsider] = server("a", "b", "spectator", "outsider");
    for (const socket of [a, b, spectator]) await join(socket, "b", socket.id);
    await join(outsider, "other");
    const variants = [
        ["voice-signal", "to", "signal", "from"],
        ["voiceOffer", "targetId", "offer", "fromId"],
        ["voiceAnswer", "targetId", "answer", "fromId"],
        ["voiceIceCandidate", "targetId", "candidate", "fromId"]
    ];
    for (const [event, target, field, from] of variants) {
        a.receive(event, { [target]: pid(outsider), [field]: "blocked" });
        a.receive(event, { [target]: pid(b) });
        a.receive(event, { [target]: pid(b), [field]: "payload", [from]: "forged" });
        assert.deepEqual(b.sent(event), [{ [from]: pid(a), [field]: "payload" }]);
        assert.equal(spectator.sent(event).length, 0);
        assert.equal(outsider.sent(event).length, 0);
    }
    a.receive("request_screen_share", { roomId: "other", userName: "forged" });
    a.receive("request_screen_share", { roomId: "b", userName: "forged" });
    assert.deepEqual(b.sent("notify_screen_share"), [{ userId: pid(a), userName: "a" }]);
    assert.equal(spectator.sent("notify_screen_share").length, 1);
    assert.equal(outsider.sent("notify_screen_share").length, 0);
});

test("resume restores the same player without duplicates and preserves private session state", async () => {
    const [a, observer] = server("a", "observer");
    await join(observer, "room");
    const confirmation = await join(a, "room", "Original");
    assert.match(pid(a), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.equal(confirmation.id, pid(a));
    assert.equal(typeof confirmation.resumeToken, "string");
    assert.ok(confirmation.resumeToken.length > 0);
    a.receive("playerMovement", { x: 77, y: 88, anim: "walk", flipX: true });
    observer.receive("playerHitRequest", { targetId: pid(a), damage: 25 });
    const original = (await snapshot(observer))[pid(a)];
    observer.events = [];
    a.disconnect();
    assert.deepEqual(Object.keys(await snapshot(observer)), ids(observer));
    const resumed = observer.io.connect("resumed");
    await join(resumed, "different", "Changed", credentials(a));
    assert.equal(pid(resumed), pid(a));
    assert.deepEqual((await snapshot(resumed))[pid(a)], original);
    await join(resumed, "different", "Changed", credentials(a));
    assert.deepEqual((await snapshot(resumed))[pid(a)], original);
    assert.deepEqual(Object.keys(await snapshot(observer)).sort(), ids(a, observer));
    assert.equal(observer.sent("newPlayer").length, 0);
    const publicEvents = observer.events.concat(resumed.events.filter(({ event }) => event !== "confirmJoin"));
    assert.equal(JSON.stringify(publicEvents).includes(confirmation.resumeToken), false);
    assert.equal(JSON.stringify(publicEvents).includes("resumeToken"), false);
});

test("a valid session can transfer to a new socket without removal or duplicate announcements", async () => {
    const [old, observer] = server("old", "observer");
    await join(old, "room");
    await join(observer, "room");
    observer.events = [];
    const replacement = observer.io.connect("replacement");
    await join(replacement, "room", undefined, credentials(old));
    assert.equal(pid(replacement), pid(old));
    assert.equal(old.connected, false);
    assert.equal(old.rooms.size, 0);
    assert.deepEqual(old.eventNames(), []);
    assert.equal(observer.sent("playerDisconnected").length, 0);
    assert.equal(observer.sent("newPlayer").length, 0);
    assert.deepEqual(Object.keys(await snapshot(observer)).sort(), ids(old, observer));
    const movement = { x: 11, y: 22, anim: "walk", flipX: false };
    old.receive("playerMovement", { ...movement, x: 999 });
    replacement.receive("playerMovement", movement);
    assert.deepEqual(observer.sent("playerMoved"), [{ ...movement, id: pid(old), playerId: pid(old) }]);
});

test("missing or wrong resume tokens cannot steal a player and action IDs cannot impersonate one", async () => {
    const [victim, attacker] = server("victim", "attacker");
    await join(victim, "room");
    for (const session of [{ playerId: pid(victim) }, { playerId: pid(victim), resumeToken: "wrong" }]) {
        attacker.receive("playerJoinRequest", { ...profile("room"), ...session });
        await flush();
    }
    assert.deepEqual(attacker.sent("joinRejected"), [{ reason: "invalid_session" }, { reason: "invalid_session" }]);
    assert.equal(attacker.sent("confirmJoin").length, 0);
    assert.equal(victim.connected, true);
    const movement = { x: 10, y: 20, anim: "walk", flipX: false, id: pid(victim), playerId: pid(victim) };
    attacker.receive("playerMovement", movement);
    attacker.receive("playerHitRequest", { playerId: pid(victim), targetId: pid(victim), damage: 10 });
    assert.equal(victim.sent("playerMoved").length, 0);
    assert.equal(victim.sent("playerDamaged").length, 0);
    await join(attacker, "room");
    assert.notEqual(pid(attacker), pid(victim));
    attacker.receive("playerMovement", movement);
    const players = await snapshot(victim);
    assert.equal(players[pid(victim)].x, 400);
    assert.equal(players[pid(attacker)].x, 10);
    assert.deepEqual(victim.sent("playerMoved").at(-1), {
        x: movement.x, y: movement.y, anim: movement.anim, flipX: movement.flipX,
        id: pid(attacker), playerId: pid(attacker)
    });
});

test("explicit leave removes room participation and permanently invalidates the resume token", async () => {
    const [a, observer, outsider] = server("a", "observer", "outsider");
    await join(a, "room");
    await join(observer, "room");
    await join(outsider, "other");
    a.receive("playerLeave");
    await flush();
    assert.deepEqual(a.sent("confirmLeave"), [{ playerId: pid(a) }]);
    assert.deepEqual(observer.sent("playerDisconnected"), [pid(a)]);
    assert.equal(outsider.sent("playerDisconnected").length, 0);
    assert.equal(a.rooms.has("game:room"), false);
    assert.deepEqual(Object.keys(await snapshot(observer)), ids(observer));
    assert.deepEqual(Object.keys(await snapshot(a)), []);
    observer.receive("playerMovement", { x: 33, y: 44, anim: "walk", flipX: false });
    a.receive("playerMovement", { x: 99, y: 99, anim: "walk", flipX: false });
    a.receive("voiceOffer", { targetId: pid(observer), offer: "blocked" });
    assert.equal(a.sent("playerMoved").length, 0);
    assert.equal(observer.sent("playerMoved").length, 0);
    assert.equal(observer.sent("voiceOffer").length, 0);
    const thief = observer.io.connect("thief");
    await join(thief, "room", undefined, credentials(a));
    assert.deepEqual(thief.sent("joinRejected"), [{ reason: "invalid_session" }]);
    assert.equal(thief.sent("confirmJoin").length, 0);
});

test("repeated leave followed by disconnect emits no duplicate removal or confirmation", async () => {
    const [a, observer] = server("a", "observer");
    await join(a, "room");
    await join(observer, "room");
    a.receive("playerLeave");
    await flush();
    a.receive("playerLeave");
    await flush();
    a.disconnect();
    await flush();
    assert.deepEqual(a.sent("confirmLeave"), [{ playerId: pid(a) }]);
    assert.deepEqual(observer.sent("playerDisconnected"), [pid(a)]);
    assert.deepEqual(Object.keys(await snapshot(observer)), ids(observer));
});
