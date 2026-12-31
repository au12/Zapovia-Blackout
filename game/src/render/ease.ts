/**
 * Seconds since the last picture, made safe. The first picture's time stamp can lie BEFORE the clock was started (requestAnimationFrame
 * reports when the frame began, not when it runs), and after a slow load that is a second or more in the past. A negative step turns
 * every eased value around: 1 - exp(+25 * 1.2) threw a mouth 10^13 m away.
 */
export const safeStep = (dt: number): number => (dt > 0 ? Math.min(dt, 0.1) : 0);
/** moves `a` toward `b`, never past it, whatever the step */
export const ease = (a: number, b: number, rate: number, dt: number): number => (dt > 0 ? a + (b - a) * (1 - Math.exp(-rate * dt)) : a);
