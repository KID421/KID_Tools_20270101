import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// 把這一版的檔案清單寫進 sw.js，第一次打開後就能離線使用
function offlineFiles(): Plugin {
  let outDir = ''
  return {
    name: 'offline-files',
    apply: 'build',
    configResolved(c) {
      outDir = join(c.root, c.build.outDir)
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => join(f.parentPath, f.name).slice(outDir.length + 1))
        .sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)))
      const urls = ['./', ...files.filter((f) => f !== 'index.html').map((f) => `./${f}`)]
      const sw = join(outDir, 'sw.js')
      writeFileSync(
        sw,
        readFileSync(sw, 'utf8')
          .replace("BUILD = 'dev'", `BUILD = '${hash.digest('hex').slice(0, 12)}'`)
          .replace('FILES = []', `FILES = ${JSON.stringify(urls)}`),
      )
    },
  }
}

// 相對路徑，部署在 GitHub Pages 的子路徑也能載入
export default defineConfig({ base: './', plugins: [react(), offlineFiles()] })
