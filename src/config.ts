export const config = {
  socketUrl: (import.meta.env.VITE_SOCKET_URL as string | undefined)?.replace(/\/$/, '') ?? 'http://localhost:3000',
  livekitUrl: (import.meta.env.VITE_LIVEKIT_URL as string | undefined) ?? 'wss://shroom-kt2956hu.livekit.cloud',
  assetsBaseUrl: '/assets',
};
