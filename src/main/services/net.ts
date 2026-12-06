import { createHash } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

export const USER_AGENT = 'LimyrxLauncher/1.0.278 (+https://limyrx.dev)'

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

export async function httpText(url: string, init: RequestInit = {}): Promise<string> {
  const res = await fetch(url, {
    ...init,
    headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) }
  })
  const text = await res.text()
  if (!res.ok) throw new HttpError(`Request failed (${res.status}): ${url}`, res.status, text)
  return text
}

export async function httpJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const text = await httpText(url, init)
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HttpError(`Invalid JSON from ${url}`, 200, text)
  }
}

export async function postForm<T>(url: string, form: Record<string, string>): Promise<T> {
  return httpJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString()
  })
}

export type DownloadOptions = {
  onProgress?: (received: number, total: number | null) => void
  sha256?: string
  signal?: AbortSignal
}

/** Streams a URL to disk atomically (`.part` then rename) and verifies sha256 when given. */
export async function downloadFile(url: string, dest: string, options: DownloadOptions = {}): Promise<void> {
  const { onProgress, sha256, signal } = options
  await fsp.mkdir(path.dirname(dest), { recursive: true })
  const part = `${dest}.part`

  const res = await fetch(url, {
    signal,
    redirect: 'follow',
    headers: { 'User-Agent': USER_AGENT }
  })
  if (!res.ok || !res.body) {
    throw new HttpError(`Download failed (${res.status}): ${url}`, res.status, await res.text().catch(() => ''))
  }

  const totalHeader = res.headers.get('content-length')
  const total = totalHeader ? Number(totalHeader) : null
  let received = 0
  const hash = createHash('sha256')

  const source = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream)
  source.on('data', (chunk: Buffer) => {
    received += chunk.length
    hash.update(chunk)
    onProgress?.(received, total)
  })

  try {
    await pipeline(source, fs.createWriteStream(part), { signal })
    if (sha256 && hash.digest('hex').toLowerCase() !== sha256.toLowerCase()) {
      throw new Error(`Checksum mismatch for ${path.basename(dest)}`)
    }
    await fsp.rename(part, dest)
  } catch (error) {
    await fsp.rm(part, { force: true }).catch(() => undefined)
    throw error
  }
}

export async function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = fs.createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
