/** Converte "assets/x" (formato do catálogo e dos mapas) na URL real servida pelo front. */
export function resolveAssetUrl(baseUrl: string, url: string): string {
  if (!url.startsWith('assets/')) return url;
  return `${baseUrl.replace(/\/$/, '')}/${url.slice('assets/'.length)}`;
}
