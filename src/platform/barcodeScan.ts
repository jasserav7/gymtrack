// Lectura de códigos de barras con la cámara. Usa el detector nativo del navegador (Chrome/Android) y,
// donde no existe (iPhone, Firefox), zxing-wasm cargado solo cuando hace falta.

export interface Detector {
  /** Lee un fotograma del video; devuelve el texto del primer código o null. */
  detect(video: HTMLVideoElement): Promise<string | null>
}

interface NativeDetector {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>
}
interface NativeDetectorCtor {
  new (options?: { formats: string[] }): NativeDetector
  getSupportedFormats?: () => Promise<string[]>
}

const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a']
const ZXING_FORMATS = ['EAN-13', 'EAN-8', 'UPC-A'] as const

export const cameraAvailable = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

async function nativeDetector(): Promise<Detector | null> {
  const Ctor = (globalThis as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector
  if (!Ctor) return null
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? NATIVE_FORMATS
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f))
    if (formats.length === 0) return null
    const d = new Ctor({ formats })
    return { detect: async (video) => (await d.detect(video))[0]?.rawValue ?? null }
  } catch {
    return null
  }
}

async function zxingDetector(): Promise<Detector> {
  const [{ readBarcodes, prepareZXingModule }, wasm] = await Promise.all([
    import('zxing-wasm/reader'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  // El .wasm se sirve desde nuestro propio dominio (no desde un CDN).
  await prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path) },
    fireImmediately: true,
  })
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return {
    async detect(video) {
      if (!ctx || !video.videoWidth) return null
      // Se reduce el fotograma: es más rápido y basta para códigos de barras.
      const scale = Math.min(1, 960 / video.videoWidth)
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const results = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
        formats: [...ZXING_FORMATS],
        maxNumberOfSymbols: 1,
      })
      return results[0]?.text ?? null
    },
  }
}

export async function createDetector(): Promise<Detector> {
  return (await nativeDetector()) ?? (await zxingDetector())
}
