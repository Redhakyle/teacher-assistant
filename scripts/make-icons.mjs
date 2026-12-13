// Generates the PWA icons (192, 512, maskable 512) from inline SVG. Run: npm run icons
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

// Glyph: an open book with a small check mark, white on calm green.
const glyph = `
  <path d="M96 150 Q176 118 256 150 L256 370 Q176 338 96 370 Z" fill="none" stroke="#fff" stroke-width="22" stroke-linejoin="round"/>
  <path d="M416 150 Q336 118 256 150 L256 370 Q336 338 416 370 Z" fill="none" stroke="#fff" stroke-width="22" stroke-linejoin="round"/>
  <path d="M300 250 l28 28 l52 -60" fill="none" stroke="#F2C14E" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>`;

const regular = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="116" fill="#2F7D5B"/>${glyph}</svg>`;
// Maskable: full-bleed background, glyph scaled into the 80% safe zone.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#2F7D5B"/>
  <g transform="translate(256 256) scale(0.74) translate(-256 -260)">${glyph}</g></svg>`;

writeFileSync('public/icons/icon.svg', regular);
await sharp(Buffer.from(regular)).resize(192, 192).png().toFile('public/icons/icon-192.png');
await sharp(Buffer.from(regular)).resize(512, 512).png().toFile('public/icons/icon-512.png');
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile('public/icons/icon-maskable-512.png');
await sharp(Buffer.from(regular)).resize(180, 180).flatten({ background: '#2F7D5B' }).png().toFile('public/icons/apple-touch-icon.png');
console.log('icons written');
