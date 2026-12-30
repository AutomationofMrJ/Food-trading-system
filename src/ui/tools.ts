/** True when someone asked their device for less motion. */
export const calmMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const plural = (n: number, one: string, many = `${one}s`): string => (n <= 1 ? one : many);
