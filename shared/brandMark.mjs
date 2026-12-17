export function getCaixaFacilLogoSvg({ size = 40, variant = 'inverted' } = {}) {
  const isInverted = variant !== 'mark';
  const bgFill = isInverted ? '#f7f9f8' : '#06525c';
  const spineFill = isInverted ? '#06525c' : '#f7f9f8';
  const spineOpacity = isInverted ? '0.14' : '0.22';
  const strokeMain = isInverted ? '#04383f' : '#f7f9f8';
  const strokeAccent = isInverted ? '#06525c' : '#f7f9f8';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 36 36" fill="none" aria-hidden="true">
  <rect width="36" height="36" rx="9" fill="${bgFill}" />
  <rect x="9.5" y="9" width="3" height="18" rx="1" fill="${spineFill}" fill-opacity="${spineOpacity}" />
  <rect x="8.5" y="8" width="19" height="20" rx="3" stroke="${strokeMain}" stroke-width="2.2" stroke-linejoin="round" />
  <line x1="13" y1="8.5" x2="13" y2="27.5" stroke="${strokeMain}" stroke-width="2" />
  <line x1="16" y1="13.5" x2="24" y2="13.5" stroke="${strokeMain}" stroke-width="2.2" stroke-linecap="round" />
  <path d="M16 20.5L18.8 23.2L24.2 17.5" stroke="${strokeAccent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;
}

export function drawCaixaFacilLogoOnCanvas(ctx, x, y, size) {
  function rr(px, py, pw, ph, r) {
    ctx.beginPath();
    ctx.moveTo(px + r, py);
    ctx.lineTo(px + pw - r, py);
    ctx.quadraticCurveTo(px + pw, py, px + pw, py + r);
    ctx.lineTo(px + pw, py + ph - r);
    ctx.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
    ctx.lineTo(px + r, py + ph);
    ctx.quadraticCurveTo(px, py + ph, px, py + ph - r);
    ctx.lineTo(px, py + r);
    ctx.quadraticCurveTo(px, py, px + r, py);
    ctx.closePath();
  }

  var scale = size / 36;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  rr(0, 0, 36, 36, 9);
  ctx.fillStyle = '#f7f9f8';
  ctx.fill();

  rr(9.5, 9, 3, 18, 1);
  ctx.fillStyle = 'rgba(6, 82, 92, 0.14)';
  ctx.fill();

  rr(8.5, 8, 19, 20, 3);
  ctx.strokeStyle = '#04383f';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(13, 8.5);
  ctx.lineTo(13, 27.5);
  ctx.strokeStyle = '#04383f';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(16, 13.5);
  ctx.lineTo(24, 13.5);
  ctx.strokeStyle = '#04383f';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(16, 20.5);
  ctx.lineTo(18.8, 23.2);
  ctx.lineTo(24.2, 17.5);
  ctx.strokeStyle = '#06525c';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}
