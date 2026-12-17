export function getCaixaFacilLogoSvg(opts?: {
  size?: number;
  variant?: 'inverted' | 'mark';
}): string;

export function drawCaixaFacilLogoOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void;
