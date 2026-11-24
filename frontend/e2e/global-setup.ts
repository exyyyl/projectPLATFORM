import { spawn, spawnSync } from 'node:child_process'
import process from 'node:process'

const host = '127.0.0.1'
const port = 5173
const origin = `http://${host}:${port}`

async function isServerAvailable(): Promise<boolean> {
  try {
    const response = await fetch(origin)
    return response.ok
  } catch {
    return false
  }
}

export default async function globalSetup(): Promise<() => void> {
  if (await isServerAvailable()) {
    return () => undefined
  }

  const viteProcess = spawn(
    process.execPath,
    ['./node_modules/vite/bin/vite.js', '--host', host, '--port', String(port), '--strictPort'],
    {
      detached: process.platform !== 'win32',
      stdio: 'ignore',
      windowsHide: true,
    },
  )

  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (viteProcess.exitCode !== null) {
      throw new Error(`Vite завершился до запуска тестов (код ${viteProcess.exitCode})`)
    }

    if (await isServerAvailable()) {
      return () => {
        if (viteProcess.exitCode !== null || viteProcess.pid === undefined) return

        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/PID', String(viteProcess.pid), '/T', '/F'], {
            stdio: 'ignore',
          })
          return
        }

        process.kill(-viteProcess.pid, 'SIGTERM')
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 200))
  }

  throw new Error(`Vite не стал доступен по ${origin} за 30 секунд`)
}
