import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { launcher } from './services/launcher'
import { logsDir } from './services/paths'
import type { LauncherUpdate } from '../shared/types'

let forwarding = false

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('limyrx:getState', () => launcher.getState())

  ipcMain.handle('limyrx:login', () => launcher.login())
  ipcMain.handle('limyrx:loginOffline', (_event, name: unknown) =>
    launcher.loginOffline(typeof name === 'string' ? name : '')
  )
  ipcMain.handle('limyrx:logout', () => launcher.logout())
  ipcMain.handle('limyrx:cancelLogin', () => launcher.cancelLogin())

  ipcMain.handle('limyrx:launch', () => launcher.launch())
  ipcMain.handle('limyrx:cancelLaunch', () => launcher.cancelLaunch())

  ipcMain.handle('limyrx:updateSettings', (_event, patch) => launcher.updateSettings(patch))
  ipcMain.handle('limyrx:refreshUpdate', async () => {
    await launcher.refreshUpdate()
    return launcher.getState().update
  })

  ipcMain.handle('limyrx:refreshLauncherUpdate', async () => {
    return launcher.refreshLauncherUpdate()
  })

  ipcMain.handle('limyrx:installLauncherUpdate', async (_event, update: unknown) => {
    if (!update || typeof update !== 'object') return { ok: false, error: 'Invalid update payload.' }
    const result = await launcher.installLauncherUpdate(update as LauncherUpdate)
    if (result.ok) {
      launcher.emit('log', `Limyrx Client ${(update as LauncherUpdate).version} installed.`)
    }
    return result
  })

  ipcMain.handle('limyrx:pickJava', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select Java executable',
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : []
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })

  ipcMain.handle('limyrx:pickGameDir', async () => {
    const current = launcher.getState().settings.gameDir
    const result = await dialog.showOpenDialog({
      title: 'Select game directory',
      properties: ['openDirectory'],
      defaultPath: fs.existsSync(current) ? current : undefined
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })

  ipcMain.handle('limyrx:openGameDir', async () => {
    const dir = launcher.getState().settings.gameDir
    fs.mkdirSync(dir, { recursive: true })
    await shell.openPath(dir)
  })

  ipcMain.handle('limyrx:openLogs', async () => {
    await shell.openPath(launcher.openLogsPath())
  })

  ipcMain.handle('limyrx:openUrl', async (_event, url: unknown) => {
    if (typeof url !== 'string') return
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      await shell.openExternal(parsed.toString())
    }
  })

  ipcMain.handle('limyrx:getSystemInfo', () => ({
    totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion()
  }))

  ipcMain.on('window:minimize', () => getWindow()?.minimize())
  ipcMain.on('window:toggle-maximize', () => {
    const win = getWindow()
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on('window:close', () => getWindow()?.close())

  if (forwarding) return
  forwarding = true

  launcher.onStateChange((state) => {
    getWindow()?.webContents.send('limyrx:state', state)
  })
  launcher.onDeviceCode((info) => {
    getWindow()?.webContents.send('limyrx:device-code', info)
  })
  launcher.onLog((line) => {
    getWindow()?.webContents.send('limyrx:log', line)
  })

  launcher.on('game-window-ready', () => {
    if (!launcher.getState().settings.keepLauncherOpen) getWindow()?.hide()
  })
  launcher.on('game-exit', () => getWindow()?.show())
}

/** Keeps the typechecker honest about the runtime path used by the logs button. */
export function logsPathForDiagnostics(): string {
  return path.join(logsDir(), 'launcher.log')
}
