/**
 * Home.tsx — 承载游戏画布的外壳页面。
 * React 只拥有 DOM 外壳（canvas）；游戏内一切渲染/逻辑都在 src/game/ 中，
 * 不触发 React 重渲染。
 */

import { useEffect, useRef } from 'react'
import { startGame, stopGame } from '@/game/boot'

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    startGame(canvas)
    return () => stopGame()
  }, [])

  return (
    <div id="game-root">
      <canvas id="game-canvas" ref={canvasRef} />
    </div>
  )
}
