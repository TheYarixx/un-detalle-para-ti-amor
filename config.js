/**
 * ============================================================================
 * CONFIGURACIÓN CENTRALIZADA DE LA EXPERIENCIA
 * ============================================================================
 * Edita los valores de este archivo libremente sin necesidad de modificar la
 * lógica de script.js.
 */

const CONFIG = {
  /**
   * Frase final que formarán las partículas doradas en los Actos 3 y 4.
   * Soporta saltos de línea manuales usando "\n".
   * Si una línea es muy larga para la pantalla, también se ajustará
   * automáticamente para mantener siempre una lectura clara y centrada.
   */
  finalText: "Te amo sin importar qué;\nDios guía nuestro camino\ny sabe lo que viene.",

  /**
   * Ruta del archivo de música (relativa a index.html).
   * Si el archivo aún no existe en la carpeta, el sistema manejará el error
   * silenciosamente sin interrumpir ni dañar la animación.
   */
  audioSrc: "musica.mp3",

  /**
   * Configuración de volumen y transición del audio.
   */
  audio: {
    volumeLow: 0.16,       // Volumen tenue durante el Acto 1 (0.0 a 1.0)
    volumeHigh: 0.85,      // Volumen principal en los Actos 2, 3 y 4
    fadeDurationMs: 2600   // Duración de la subida gradual de volumen en el Acto 2
  },

  /**
   * Tiempos en milisegundos para cada acto de la escena.
   * Por defecto:
   * - Acto 1 (El intento y el caos):   0 ms  ->  5,000 ms (0s a 5s)
   * - Acto 2 (El destello de luz): 5,000 ms  ->  8,000 ms (5s a 8s)
   * - Acto 3 (El orden y armonía): 8,000 ms  -> 13,000 ms (8s a 13s)
   * - Acto 4 (Cierre vivo):       13,000 ms en adelante
   */
  timings: {
    act1Duration: 5000,    // Duración total del Acto 1 (ms)
    stumbleAt: 2150,       // Momento exacto del Acto 1 en que el personaje tropieza (ms)
    act2Duration: 3000,    // Duración total del Acto 2 (ms)
    act3Duration: 5000     // Duración total del Acto 3 (ms)
  },

  /**
   * Paleta de colores (Dark Celestial -> Luz Cálida).
   */
  colors: {
    bgTop: "#060914",          // Azul medianoche profundo superior
    bgBottom: "#0D152B",       // Azul medianoche inferior
    ambientBlue: "#6C8EAD",    // Azul hielo tenue para partículas iniciales
    ambientPale: "#A8C6DF",    // Azul hielo luminoso para detalles del caos
    goldAmber: "#FFD166",      // Dorado ámbar del haz celestial
    goldSoft: "#F4A261",       // Oro suave de transición y destellos
    warmWhite: "#FFF8E7",      // Blanco cálido de máximo brillo y legibilidad
    characterFill: "#0D1730",  // Relleno sutil de la silueta del personaje
    characterStroke: "#8CB4D8" // Trazo base del personaje en la fase nocturna
  },

  /**
   * Ajustes visuales y tipográficos para la frase final.
   */
  typography: {
    fontFamily: '"Georgia", "Palatino Linotype", "Book Antiqua", serif',
    fontWeight: "700",
    lineHeightMultiplier: 1.28,
    maxWidthRatio: 0.68,       // Ancho máximo del bloque de texto (deja buenos márgenes laterales)
    sampleDensity: 3           // Distancia en píxeles para muestreo (menor = más nitidez)
  },

  /**
   * Ajustes cinematográficos e interactivos.
   */
  cinematic: {
    ambientParticleCount: 85,  // Partículas ambientales flotando lento
    fallingSparkleCount: 48,   // Destellos dorados suaves que caen en el Acto 4
    finalCameraZoom: 1.045,    // Zoom sutil hacia el centro en el acto final
    mouseRadius: 115,          // Radio de influencia del cursor en el Acto 4 (px)
    mouseRepelStrength: 18     // Desplazamiento suave máximo sin perder legibilidad (px)
  }
};
