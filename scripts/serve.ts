#!/usr/bin/env bun
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { extname, resolve, sep } from 'node:path'

const ROOT = resolve(process.cwd(), process.argv[2] ?? 'dist/client')
const PORT = Number.parseInt(process.env.PORT ?? '4173', 10)
const HOST = process.env.HOST?.trim() || '127.0.0.1'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2'
}

function contentType(path: string): string {
  return MIME_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream'
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function sendFile(
  res: ServerResponse,
  path: string,
  status: number,
  method: string | undefined
): void {
  let size: number
  try {
    size = statSync(path).size
  } catch {
    sendNotFound(res, method)
    return
  }

  res.writeHead(status, {
    'content-type': contentType(path),
    'content-length': size,
    'cache-control': 'no-store'
  })
  if (method === 'HEAD') {
    res.end()
    return
  }
  const stream = createReadStream(path)
  stream.on('error', () => res.destroy())
  stream.pipe(res)
}

function sendNotFound(res: ServerResponse, method: string | undefined): void {
  const notFound = resolve(ROOT, '404.html')
  if (existsSync(notFound)) {
    sendFile(res, notFound, 404, method)
    return
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
  res.end(method === 'HEAD' ? undefined : 'Not Found')
}

function resolveRequest(pathname: string): string | null {
  const relative = pathname.replace(/^\/+/, '')
  const target = resolve(ROOT, relative)
  if (target !== ROOT && !target.startsWith(`${ROOT}${sep}`)) return null
  return target
}

const server = createServer((req, res) => {
  const method = req.method ?? 'GET'
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' })
    res.end('Method Not Allowed')
    return
  }

  let pathname: string
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Bad Request')
    return
  }

  const target = resolveRequest(pathname)
  if (!target) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Bad Request')
    return
  }

  if (pathname === '/404' || pathname === '/404/' || pathname === '/404.html') {
    sendNotFound(res, method)
    return
  }

  if (pathname === '/' || pathname === '/index.html') {
    sendFile(res, resolve(ROOT, 'index.html'), 200, method)
    return
  }

  if (pathname === '/about' || pathname === '/about/') {
    sendFile(res, resolve(ROOT, 'about/index.html'), 200, method)
    return
  }

  if (pathname === '/cv' || pathname === '/cv/') {
    sendFile(res, resolve(ROOT, 'cv/index.html'), 200, method)
    return
  }

  if (isFile(target)) {
    sendFile(res, target, 200, method)
    return
  }

  try {
    if (statSync(target).isDirectory()) {
      const index = resolve(target, 'index.html')
      if (isFile(index)) {
        sendFile(res, index, 200, method)
        return
      }
    }
  } catch {
    // fall through to the rendered 404 page
  }

  sendNotFound(res, method)
})

server.listen(PORT, HOST, () => {
  console.log(`[serve] serving ${ROOT} at http://${HOST}:${PORT}`)
})
