import type { LimyrxApi } from '../shared/types'

declare global {
  interface Window {
    limyrx: LimyrxApi
  }
}

export {}
