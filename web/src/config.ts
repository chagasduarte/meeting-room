export const config = {
  // Vazio (VITE_SOCKET_URL=) = mesma origem do site, usado na imagem Docker única.
  socketUrl: ((import.meta.env.VITE_SOCKET_URL as string | undefined) ?? 'http://localhost:3000').replace(/\/$/, '') || window.location.origin,
  livekitUrl: (import.meta.env.VITE_LIVEKIT_URL as string | undefined) ?? 'wss://shroom-kt2956hu.livekit.cloud',
  assetsBaseUrl: '/assets',
};
