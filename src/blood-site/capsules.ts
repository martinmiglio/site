// Native pointer interaction for the CSS capsule background. The capsules
// themselves are rendered by Blood as static HTML and styled with CSS; this
// only updates the CSS custom properties that drive their spring motion.
export function attachCapsules(): () => void {
  const stage = document.getElementById('capsules-stage')
  if (!stage) return () => {}

  let rafHandle = 0
  let updatePending = false
  let pointerClientX = 0
  let pointerClientY = 0
  // The stage is positioned in viewport percentages, so its rect only shifts on resize.
  let stageRect = stage.getBoundingClientRect()
  let lastActive = ''
  let lastX = Number.NaN
  let lastY = Number.NaN

  const refreshStageRect = () => {
    const rect = stage.getBoundingClientRect()
    if (rect.width && rect.height) stageRect = rect
  }

  const deactivate = () => {
    if (lastActive !== '0') {
      lastActive = '0'
      stage.style.setProperty('--active', '0')
    }
  }

  const commit = () => {
    updatePending = false
    if (stageRect.width === 0 || stageRect.height === 0) return
    const relX = (pointerClientX - stageRect.left) / stageRect.width
    const relY = (pointerClientY - stageRect.top) / stageRect.height
    const inRange = relY >= 0 && relY <= 1
    if (inRange) {
      const nextX = Math.round(relX * 1000) / 1000
      const nextY = Math.round(Math.max(0.01, Math.min(0.87, relY)) * 1000) / 1000
      if (nextX !== lastX) {
        lastX = nextX
        stage.style.setProperty('--pointer-x', String(nextX))
      }
      if (nextY !== lastY) {
        lastY = nextY
        stage.style.setProperty('--pointer-y', String(nextY))
      }
    }
    const nextActive = inRange ? '1' : '0'
    if (nextActive !== lastActive) {
      lastActive = nextActive
      stage.style.setProperty('--active', nextActive)
    }
  }

  const scheduleCommit = () => {
    if (!updatePending) {
      updatePending = true
      rafHandle = requestAnimationFrame(commit)
    }
  }

  const reduceMotion =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null

  const onPointerMove = (e: PointerEvent) => {
    if (reduceMotion?.matches || stage.closest('[data-nav-state="detail"]')) {
      deactivate()
      return
    }
    if (stageRect.width === 0 || stageRect.height === 0) refreshStageRect()
    pointerClientX = e.clientX
    pointerClientY = e.clientY
    scheduleCommit()
  }

  // Mouse button release leaves the cursor in place; only touch/pen lift deactivates.
  const deactivateOnTouchOrPenRelease = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') deactivate()
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerup', deactivateOnTouchOrPenRelease, { passive: true })
  window.addEventListener('pointercancel', deactivateOnTouchOrPenRelease, { passive: true })
  window.addEventListener('resize', refreshStageRect)
  document.documentElement.addEventListener('pointerleave', deactivate, { passive: true })
  document.addEventListener('visibilitychange', deactivate, { passive: true })
  window.addEventListener('blur', deactivate, { passive: true })

  return () => {
    cancelAnimationFrame(rafHandle)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', deactivateOnTouchOrPenRelease)
    window.removeEventListener('pointercancel', deactivateOnTouchOrPenRelease)
    window.removeEventListener('resize', refreshStageRect)
    document.documentElement.removeEventListener('pointerleave', deactivate)
    document.removeEventListener('visibilitychange', deactivate)
    window.removeEventListener('blur', deactivate)
  }
}
