import { Request, Response } from 'express';
import { liveKitService } from '../services/livekit.service';
import type { GameSocketApi } from '../socket/game.socket';

export class LiveKitController {
    /**
     * `user` must be the playerId and the Bearer token its resumeToken, and `room`
     * must be the room the player is currently in; otherwise anyone could mint
     * tokens for any identity.
     */
    public async getToken(req: Request, res: Response, game: GameSocketApi): Promise<Response> {
        try {
            const room = req.query['room'];
            const user = req.query['user'];
            if (typeof room !== 'string' || typeof user !== 'string' || !room || !user) {
                return res.status(400).json({
                    error: 'Parâmetros "room" e "user" são obrigatórios.'
                });
            }

            const match = /^Bearer (.+)$/.exec(req.header('authorization') ?? '');
            const playerRoom = game.authorize(user, match?.[1]);
            if (!playerRoom || playerRoom !== room) {
                return res.status(401).json({ error: 'Sessão inválida.' });
            }

            const token = await liveKitService.generateToken(room, user);

            return res.json({ token });
        } catch (error: any) {
            console.error('Erro no LiveKitController:', error.message);
            return res.status(500).json({ error: 'Erro ao processar token.' });
        }
    }
}

export const liveKitController = new LiveKitController();
