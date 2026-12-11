import { drive, flashback as ink, gray, green } from '../brand/colors.ts'

export type BadgeArt = 'sunset' | 'vhs' | 'polaroid'

// Each illustration shares a 208 x 80 window with the headline. The pill crops it to a small stamp.
function sunset(): string {
  return (
    `<defs>` +
    `<linearGradient id="gw-sky" x2="0" y2="1"><stop stop-color="${drive.ink}"/><stop offset=".44" stop-color="${drive.grape}"/><stop offset=".73" stop-color="${drive.sunset}"/><stop offset="1" stop-color="${drive.ink}"/></linearGradient>` +
    `<linearGradient id="gw-sun" x2="0" y2="1"><stop stop-color="${ink.paper}"/><stop offset=".3" stop-color="${ink.yellow}"/><stop offset="1" stop-color="${ink.magenta}"/></linearGradient>` +
    `<linearGradient id="gw-dusk"><stop offset=".42" stop-color="${drive.ink}"/><stop offset=".68" stop-color="${drive.ink}" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="gw-disc"><circle cx="161" cy="38" r="29"/></clipPath></defs>` +
    `<path fill="url(#gw-sky)" d="M0 0h208v80H0z"/>` +
    `<path clip-path="url(#gw-disc)" fill="url(#gw-sun)" d="M132 9h58v22h-58zM132 32h58v5h-58zM132 39h58v4h-58zM132 45h58v3h-58zM132 51h58v2h-58zM132 56h58v1h-58z"/>` +
    `<path fill="${drive.plum}" d="M72 36l20 11 17-6 7 4 12-6 10 12 9-2 14 10 16-13 5 2 15-11 11 4v39H72Z"/>` +
    `<path fill="${drive.midnight}" d="M66 37l43 12 12-3 18 9 5-1 17 6 12-6 10 1 11-6 14-3v34H66Z"/>` +
    `<path stroke="${ink.violet}" stroke-width=".7" fill="none" d="M88 60h120M88 64h120M88 70h120M88 78h120M134 60l-35 20m50-20-19 20m58-20 20 12m-35-12 20 20"/>` +
    `<path fill="${drive.ink}" stroke="${ink.pink}" d="M139 80l20-20h4l20 20"/><path stroke="${ink.paper}" stroke-width="1.5" d="M161 63v2m0 3v4m0 4v4"/>` +
    `<path fill="${drive.shadow}" d="M196 60q-4-18-10-33l2-1q8 15 12 34zM187 28q-17-6-20 6 5-5 17-5-11 3-10 13 4-8 13-13 7 6 7 12 4-8-4-13 9-2 15 6-1-11-15-8 6-7 14-6-11-5-16 4 0-11-11-12l9 12q-12-10-18 1 11-5 19 3Z"/>` +
    `<path fill="${ink.cyan}" d="M121 12l1.6 5 5 1.6-5 1.6-1.6 5-1.6-5-5-1.6 5-1.6zM199 5h2v2h-2zM138 6h1.6v1.6H138z"/>` +
    `<path fill="url(#gw-dusk)" d="M0 0h208v80H0z"/>`
  )
}

function reel(x: number): string {
  return (
    `<g transform="translate(${x} 40)">` +
    `<rect x="-18" y="-27" width="36" height="54" rx="4" fill="${drive.shadow}" stroke="${gray[4]}"/>` +
    `<circle r="15" fill="${ink.cream}"/><circle r="12" fill="none" stroke="${ink.inkMuted}" stroke-width="2.5" stroke-dasharray=".7 1.8"/>` +
    `<circle r="8" fill="${ink.night}" stroke="${ink.cream}" stroke-width="5" stroke-dasharray="2.4 6"/>` +
    `<path stroke="${gray[4]}" stroke-width="3" stroke-dasharray="1 3" d="M-9-21H9M-9 21H9"/></g>`
  )
}

function vhs(pill: boolean): string {
  const bands = [ink.yellow, ink.orange, ink.magenta, ink.violet, ink.cyan]
  return (
    `<rect x=".5" y=".5" width="207" height="79" rx="6" fill="${ink.base}" stroke="${gray[4]}"/>` +
    `<path d="M10 6h188M10 74h188" stroke="${gray[4]}" stroke-width="4" stroke-opacity=".55" stroke-dasharray="1 2"/>` +
    reel(25) + reel(183) +
    `<rect x="46" y="11" width="116" height="58" rx="2" fill="${ink.cream}"/>` +
    bands.map((color, i) => `<path fill="${color}" d="M${61 + i * 18} 11h18l-6 8H${55 + i * 18}z"/>`).join('') +
    `<path stroke="${ink.ink}" d="M46 19h116"/>` +
    (pill ? `<path stroke="${ink.inkMuted}" stroke-width="4" d="M60 35h88M60 47h88M60 59h62"/>` : '')
  )
}

function polaroid(): string {
  return (
    `<defs><linearGradient id="gw-film" x2="0" y2="1"><stop stop-color="${green[6]}"/><stop offset=".3" stop-color="${ink.deepCyan}"/><stop offset=".7" stop-color="${drive.peach}"/></linearGradient></defs>` +
    `<g transform="translate(128 4) rotate(-4 37 36)">` +
    `<rect width="74" height="72" fill="${ink.paper}" stroke="${ink.sepia}" stroke-opacity=".55"/>` +
    `<path fill="url(#gw-film)" d="M5 5h64v52H5z"/><circle cx="38" cy="33" r="10" fill="${ink.cream}"/>` +
    `<path fill="${ink.sepia}" d="M5 29l10-7 8 10 5-1 9 8 10-6 5 1 12-12 5 5v30H5Z"/>` +
    `<path fill="${ink.deepCyan}" d="M5 28l10 7 6-1 16 10 10-7 6 2 16-12v30H5Z"/>` +
    `<path fill="${green[6]}" d="M5 39l8 3-4-1 3-6-2 1 3-7 3 7-2-1 4 8 8 3 10 4 14-7 4-8 3 6 3-7-1 1 3-9 3 9-2-1 3 5 3-2v20H5Z"/>` +
    `<path fill="none" stroke="${ink.ink}" stroke-width="1.4" stroke-linecap="round" d="M19 65q12-4 33-2l-9 3 13-1"/></g>`
  )
}

export function badgeArt(art: BadgeArt, x: number, y: number, pill = false): string {
  const drawing = art === 'sunset' ? sunset() : art === 'vhs' ? vhs(pill) : polaroid()
  const viewBox = pill && art !== 'vhs' ? '116 0 92 80' : '0 0 208 80'
  return `<svg x="${x}" y="${y}" width="${pill ? 62 : 208}" height="${pill ? 32 : 80}" viewBox="${viewBox}" aria-hidden="true">${drawing}</svg>`
}
