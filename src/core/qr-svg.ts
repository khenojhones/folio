import { encode } from 'uqr';

const DEFAULT_SIZE_PX = 128;
const QUIET_ZONE_MODULES = 2;

export function renderQrSvg(payload: string, sizePx: number = DEFAULT_SIZE_PX): string {
  const dimension = Number.isFinite(sizePx) && sizePx > 0 ? Math.round(sizePx) : DEFAULT_SIZE_PX;
  const qr = encode(payload, { ecc: 'M', border: QUIET_ZONE_MODULES });
  const total = qr.size;

  const segments: string[] = [];
  for (let y = 0; y < total; y += 1) {
    const row = qr.data[y];
    let x = 0;
    while (x < total) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < total && row[x]) {
        x += 1;
      }
      const run = x - start;
      segments.push(`M${start} ${y}h${run}v1h-${run}z`);
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${dimension}" height="${dimension}" shape-rendering="crispEdges" role="img" aria-label="QR code">`,
    `<rect width="${total}" height="${total}" fill="#ffffff"/>`,
    `<path d="${segments.join('')}" fill="#181715"/>`,
    `</svg>`,
  ].join('');
}
