/**
 * Tela de toque (celular, iPad): o ponteiro principal é o dedo. A mesma pergunta que o motor faz pra
 * decodificar uma faixa por vez e que a Biblioteca faz pra pedir a tela acesa (v1.4.27).
 */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}
