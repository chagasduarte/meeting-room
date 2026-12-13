import { Router } from 'express';
import { liveKitController } from '../controllers/livekit.controller';
import type { GameSocketApi } from '../socket/game.socket';

export function createLiveKitRouter(game: GameSocketApi): Router {
    const router = Router();
    router.get('/token', (req, res) => liveKitController.getToken(req, res, game));
    return router;
}
