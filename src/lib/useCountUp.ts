import { useEffect, useRef, useState } from 'react'
import { reduced } from './motion'

/** Fait défiler un nombre jusqu'à sa valeur : depuis 0 à l'apparition, puis depuis l'ancienne valeur. */
export function useCountUp(target: number | undefined, ms = 750): number | undefined {
  const [v, setV] = useState<number | undefined>(() => (target === undefined || reduced() ? target : 0))
  const from = useRef(0)
  useEffect(() => {
    if (target === undefined) {
      setV(undefined)
      return
    }
    if (reduced()) {
      setV(target)
      return
    }
    const a = from.current
    if (a === target) {
      setV(target)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      const e = 1 - Math.pow(1 - k, 3)
      setV(Math.round(a + (target - a) * e))
      if (k < 1) raf = requestAnimationFrame(step)
      else from.current = target
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      from.current = target
    }
  }, [target, ms])
  return v
}

/** Composant : nombre qui défile. */
export function CountUp({ value, ms }: { value: number; ms?: number }) {
  return useCountUp(value, ms) ?? value
}
