/**
 * Cloudflare Worker entry for the static site.
 *
 * The `/og-video.mp4` routing, method checks and HTTP Range planner live in the
 * Blood module (`blood-worker/src/worker.blood`, compiled to
 * `src/blood-worker/worker.wasm`). `src/blood-worker/shim.ts` only performs the
 * platform I/O (`env.ASSETS` fetches, body slicing and `Response` construction).
 */
import workerWasm from './blood-worker/worker.wasm'
import { createWorker } from './blood-worker/shim'

export type { Env } from './blood-worker/shim'

export default createWorker(workerWasm)
