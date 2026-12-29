import { CustomToneMapping, ShaderChunk } from 'three';

/**
 * Paso de la luz a la pantalla (mapeo de tono) propio. El de serie (ACES) aplasta los oscuros: los
 * zócalos rojos y las puertas a la sombra salían casi negros. Este deja los colores tal como se han
 * elegido y solo comprime lo muy claro (paredes al sol, faroles), sin quemarlo ni cambiarle el tono.
 */
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.08), 0.); // un punto más vivo
    const float A = 0.62; // hasta aquí, tal cual
    float p = max(color.r, max(color.g, color.b));
    if (p <= A) return color;
    float q = 1. - (1. - A) * (1. - A) / (p + 1. - 2. * A);
    vec3 tono = mix(vec3(q), color * q / p, 1. / (0.12 * (p - q) + 1.));
    // canal a canal: así el amarillo muy iluminado tira a amarillo claro y no a naranja
    vec3 canal = mix(color, 1. - (1. - A) * (1. - A) / (max(color, A) + 1. - 2. * A), step(A, color));
    return mix(tono, canal, 0.7);
  }`,
);
export const TONO = CustomToneMapping;
