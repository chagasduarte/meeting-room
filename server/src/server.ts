import 'dotenv/config'; // Carrega as chaves do seu arquivo .env
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { setupGameSocket } from './socket/game.socket';
import type { ClientToServerEvents, ServerToClientEvents } from './socket/game.events';
import { createLiveKitRouter } from './routes/livekit.routes';

const app = express();

// Middlewares
const allowedOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:4200,https://sh-room-2sqr-git-main-chagasduartes-projects.vercel.app,https://sh-room-2sqr.vercel.app')
    .split(',').map(o => o.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins, allowedHeaders: ['Authorization', 'Content-Type'] }));
app.use(express.json()); // Essencial para processar JSON se necessário

const httpServer = createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"]
    }
});

// Inicializa a lógica de Socket (Movimentação, etc)
const game = setupGameSocket(io);

app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'shroom-backend' });
});

// --- Rotas do LiveKit (exigem sessão válida do jogo) ---
app.use('/api/livekit', createLiveKitRouter(game));

// --- Front React (build do web/), servido pela mesma origem quando a pasta public/ existe ---
const publicDir = path.resolve(__dirname, '..', 'public');
if (fs.existsSync(path.join(publicDir, 'index.html'))) {
    app.use(express.static(publicDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));
}

// Usa a porta definida pelo ambiente (Vercel/Heroku) ou 3000 localmente
const PORT = process.env.PORT || 3000;

httpServer.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
    console.log(`📺 Endpoint de áudio/vídeo: http://localhost:${PORT}/api/livekit/token`);
});
