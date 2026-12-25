export type V28GpuTier = 'software' | 'integrated' | 'discrete' | 'unknown';

let cachedGpuTier: V28GpuTier | null = null;

/**
 * Classifies a WebGL UNMASKED_RENDERER_WEBGL string into a practical GPU performance tier
 * so weak laptops, office PCs with integrated GPUs (e.g. Intel UHD 730), and software renderers
 * get smooth frame rates in AUTO mode without penalizing discrete GPUs.
 */
export function classifyV28GpuRenderer(rendererString: string): V28GpuTier {
  const r = (rendererString || '').toLowerCase();
  if (!r) return 'unknown';

  if (
    /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|mesa offscreen|virtualbox|vmware/.test(r)
  ) {
    return 'software';
  }

  // Discrete / high-bandwidth GPUs
  if (/nvidia|geforce|rtx|gtx|quadro|radeon\s*rx|radeon\s*pro|apple\s*m\d|intel.*arc/.test(r)) {
    return 'discrete';
  }

  // Integrated / entry-level GPUs (Intel UHD/HD/Iris, AMD Vega iGPU, mobile Mali/older Adreno)
  if (
    /intel|uhd\s*graphics|hd\s*graphics|iris|mesa\s*intel|radeon\(tm\)\s*graphics|vega\s*[3-8]|mali-|powervr|adreno\s*\(tm\)\s*[3-6]/.test(
      r
    )
  ) {
    return 'integrated';
  }

  return 'unknown';
}

export function detectV28GpuTier(): V28GpuTier {
  if (cachedGpuTier !== null) return cachedGpuTier;
  if (typeof document === 'undefined') return 'unknown';

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null);
    if (!gl) {
      cachedGpuTier = 'unknown';
      return cachedGpuTier;
    }

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');

    cachedGpuTier = classifyV28GpuRenderer(renderer);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return cachedGpuTier;
  } catch {
    cachedGpuTier = 'unknown';
    return cachedGpuTier;
  }
}
