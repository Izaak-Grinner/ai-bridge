import type { Ref } from 'react';
import type { NameTagState } from './schema';

export const WIDTH = 360;
export const HEIGHT = 200;

const RADIUS = { rect: 0, round: 24, pill: HEIGHT / 2 } as const;

// 名札の見た目 (SVG)。capture でこの SVG を PNG にする
export function NameTag({ state, ref }: { state: NameTagState; ref?: Ref<SVGSVGElement> }) {
  const { name, title, fontSize, shape, bgColor, textColor, border, tags } = state;
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <rect x="4" y="4" width={WIDTH - 8} height={HEIGHT - 8} rx={Math.max(0, RADIUS[shape] - 4)}
        fill={bgColor} stroke={border ? textColor : 'none'} strokeWidth="4" />
      {title && <text x={WIDTH / 2} y="52" textAnchor="middle" fontSize="16" fill={textColor} opacity="0.75" fontFamily="sans-serif">{title}</text>}
      <text x={WIDTH / 2} y={HEIGHT / 2 + fontSize / 3} textAnchor="middle" fontSize={fontSize} fontWeight="bold" fill={textColor} fontFamily="sans-serif">{name}</text>
      <text x={WIDTH / 2} y={HEIGHT - 30} textAnchor="middle" fontSize="14" fill={textColor} fontFamily="sans-serif">
        {tags.map((t) => `#${t}`).join('  ')}
      </text>
    </svg>
  );
}

// SVG → PNG の data URL
export async function svgToPng(svg: SVGSVGElement, scale = 2): Promise<string> {
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * scale;
  canvas.height = HEIGHT * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}
