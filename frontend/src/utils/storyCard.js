/**
 * Renders a crisp 1080x1920 iPhone Story Flex Card PNG on HTML5 Canvas
 * and invokes native `navigator.share` (iOS share sheet) with download fallback.
 */

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || '').split(' ');
  let line = '';
  let currentY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
  }
  return currentY;
}

export async function generateStoryCardBlob({
  name,
  elfNumber,
  vibeTag,
  maxBudget = 100,
  phase = 'REGISTRATION',
}) {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');

  // Midnight velvet base
  ctx.fillStyle = '#080C0A';
  ctx.fillRect(0, 0, 1080, 1920);

  // Ambient neon glows
  const redGlow = ctx.createRadialGradient(220, 260, 40, 220, 260, 620);
  redGlow.addColorStop(0, 'rgba(255, 59, 92, 0.34)');
  redGlow.addColorStop(1, 'rgba(8, 12, 10, 0)');
  ctx.fillStyle = redGlow;
  ctx.fillRect(0, 0, 1080, 1920);

  const emeraldGlow = ctx.createRadialGradient(880, 1180, 40, 880, 1180, 680);
  emeraldGlow.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
  emeraldGlow.addColorStop(1, 'rgba(8, 12, 10, 0)');
  ctx.fillStyle = emeraldGlow;
  ctx.fillRect(0, 0, 1080, 1920);

  const goldGlow = ctx.createRadialGradient(540, 1620, 20, 540, 1620, 520);
  goldGlow.addColorStop(0, 'rgba(245, 197, 66, 0.18)');
  goldGlow.addColorStop(1, 'rgba(8, 12, 10, 0)');
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, 1080, 1920);

  // Fairy lights string across top
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-20, 170);
  ctx.quadraticCurveTo(540, 280, 1100, 155);
  ctx.stroke();

  const bulbs = [
    { x: 110, y: 192, c: '#FF3B5C' },
    { x: 290, y: 215, c: '#F5C542' },
    { x: 470, y: 224, c: '#10B981' },
    { x: 650, y: 222, c: '#FF3B5C' },
    { x: 830, y: 205, c: '#F5C542' },
    { x: 980, y: 178, c: '#10B981' },
  ];
  bulbs.forEach((b) => {
    const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, 48);
    g.addColorStop(0, b.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
    ctx.fill();
  });

  // Main glass badge card
  roundRect(ctx, 84, 340, 912, 1180, 56);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  // Top label pill
  roundRect(ctx, 290, 420, 500, 68, 34);
  ctx.fillStyle = 'rgba(245, 197, 66, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 197, 66, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F5C542';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText(`OFFICIAL ELF #${elfNumber || '01'}`, 540, 465);

  // Santa emoji
  ctx.font = '150px sans-serif';
  ctx.fillText('🎅', 540, 685);

  // Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 84px "Bricolage Grotesque", -apple-system, sans-serif';
  drawWrappedText(ctx, name || 'Secret Elf', 540, 825, 780, 94);

  // Vibe Tag
  ctx.fillStyle = '#10B981';
  ctx.font = '700 38px "Bricolage Grotesque", -apple-system, sans-serif';
  drawWrappedText(
    ctx,
    `"${vibeTag || 'Chaos Wrapped in Ribbon'}"`,
    540,
    985,
    760,
    50
  );

  // Divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(220, 1115);
  ctx.lineTo(860, 1115);
  ctx.stroke();

  // Event title
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText('SANTA AT', 540, 1200);

  ctx.fillStyle = '#FF3B5C';
  ctx.font = '800 68px "Bricolage Grotesque", -apple-system, sans-serif';
  ctx.fillText('ESHWARA NILAYAM', 540, 1280);

  // Status line
  const statusText =
    phase === 'SPIN_LIVE'
      ? '🎯 Wheel is LIVE — Match Locked'
      : `🎁 Budget Cap: ₹${maxBudget} • Drop: Dec 22`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = '600 34px -apple-system, sans-serif';
  ctx.fillText(statusText, 540, 1385);

  // Footer branding
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '500 30px "JetBrains Mono", monospace';
  ctx.fillText('srrtth.github.io/christmas', 540, 1690);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.font = '500 26px -apple-system, sans-serif';
  ctx.fillText('Screenshot or post to your Story ✨', 540, 1745);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not generate story card image.'));
      }
    }, 'image/png');
  });
}

export async function shareOrDownloadStoryCard(details) {
  const blob = await generateStoryCardBlob(details);
  const fileName = `santa-eshwara-elf-${details.elfNumber || '01'}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({
        title: 'SANTA at ESHWARA Nilayam',
        text: `Official Elf #${details.elfNumber || '01'} — ready for the Dec 22 Secret Santa spin!`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to direct download.
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
