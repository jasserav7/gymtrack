// Genera iconos PNG placeholder (sin dependencias) en public/icons.
// Uso: node scripts/gen-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const BG = [9, 9, 11] // zinc-950
const FG = [52, 211, 153] // emerald-400

function crc32(buf) {
  let c
  const table = []
  for (let n = 0; n < 256; n++) {
    c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  let crc = 0xffffffff
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

/** Icono: fondo oscuro con una "R" geométrica simple (barra + bucle) en verde. `safe` = margen extra para maskable. */
function png(size, safe) {
  const raw = Buffer.alloc(size * (size * 3 + 1))
  const m = safe ? 0.22 : 0.16
  const x0 = size * m
  const x1 = size * (1 - m)
  const w = x1 - x0
  const stem = w * 0.22
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const u = (x - x0) / w
      const v = (y - x0) / w
      let on = false
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        const stemOn = u <= stem / w
        const top = v <= 0.18 && u <= 0.85
        const mid = v >= 0.42 && v <= 0.58 && u <= 0.85
        const bowl = u >= 0.7 && u <= 0.92 && v >= 0.1 && v <= 0.5
        const leg = Math.abs(u - (0.4 + v * 0.55)) < 0.1 && v >= 0.5
        on = stemOn || top || mid || bowl || leg
      }
      const c = on ? FG : BG
      const i = row + 1 + x * 3
      raw[i] = c[0]
      raw[i + 1] = c[1]
      raw[i + 2] = c[2]
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // profundidad
  ihdr[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', png(192, false))
writeFileSync('public/icons/icon-512.png', png(512, false))
writeFileSync('public/icons/maskable-512.png', png(512, true))
writeFileSync('public/icons/apple-touch-icon.png', png(180, false))
console.log('Iconos generados en public/icons')
