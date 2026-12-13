// services/livekit.service.ts
import { AccessToken } from 'livekit-server-sdk';

export class LiveKitService {
    // Mudamos para async e o retorno para Promise<string>
    public async generateToken(roomName: string, participantName: string): Promise<string> {
        const apiKey = process.env['LIVEKIT_API_KEY'];
        const apiSecret = process.env['LIVEKIT_API_SECRET'];
        if (!apiKey || !apiSecret) {
            throw new Error('Configurações do LiveKit não encontradas.');
        }

        const at = new AccessToken(apiKey, apiSecret, {
            identity: participantName,
            name: participantName,
        });

        at.addGrant({
            roomJoin: true,
            room: roomName,
            canPublish: true,
            canSubscribe: true,
        });

        // Embora o toJwt() seja síncrono, a função sendo async encapsula o retorno em um Promise
        return at.toJwt();
    }
}

export const liveKitService = new LiveKitService();