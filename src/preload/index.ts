import { contextBridge, ipcRenderer } from 'electron'
import type {
  DeviceCodeInfo,
  InstallResult,
  LauncherState,
  LauncherUpdate,
  LimyrxApi,
  LoginResult,
  LaunchResult,
  Settings
} from '../shared/types'

const api: LimyrxApi = {
  getState: () => ipcRenderer.invoke('limyrx:getState'),

  onState(cb) {
    const listener = (_event: Electron.IpcRendererEvent, state: LauncherState) => cb(state)
    ipcRenderer.on('limyrx:state', listener)
    return () => ipcRenderer.removeListener('limyrx:state', listener)
  },

  onDeviceCode(cb) {
    const listener = (_event: Electron.IpcRendererEvent, info: DeviceCodeInfo) => cb(info)
    ipcRenderer.on('limyrx:device-code', listener)
    return () => ipcRenderer.removeListener('limyrx:device-code', listener)
  },

  onLog(cb) {
    const listener = (_event: Electron.IpcRendererEvent, line: string) => cb(line)
    ipcRenderer.on('limyrx:log', listener)
    return () => ipcRenderer.removeListener('limyrx:log', listener)
  },

  login: (): Promise<LoginResult> => ipcRenderer.invoke('limyrx:login'),
  loginOffline: (name: string): Promise<LoginResult> => ipcRenderer.invoke('limyrx:loginOffline', name),
  logout: (): Promise<void> => ipcRenderer.invoke('limyrx:logout'),
  cancelLogin: (): Promise<void> => ipcRenderer.invoke('limyrx:cancelLogin'),

  launch: (): Promise<LaunchResult> => ipcRenderer.invoke('limyrx:launch'),
  cancelLaunch: (): Promise<void> => ipcRenderer.invoke('limyrx:cancelLaunch'),

  updateSettings: (patch: Partial<Settings>): Promise<Settings> =>
    ipcRenderer.invoke('limyrx:updateSettings', patch),
  refreshUpdate: () => ipcRenderer.invoke('limyrx:refreshUpdate'),
  refreshLauncherUpdate: () => ipcRenderer.invoke('limyrx:refreshLauncherUpdate'),
  installLauncherUpdate: (update: LauncherUpdate) =>
    ipcRenderer.invoke('limyrx:installLauncherUpdate', update),

  pickJava: (): Promise<string | null> => ipcRenderer.invoke('limyrx:pickJava'),
  pickGameDir: (): Promise<string | null> => ipcRenderer.invoke('limyrx:pickGameDir'),
  openGameDir: (): Promise<void> => ipcRenderer.invoke('limyrx:openGameDir'),
  openUrl: (url: string): Promise<void> => ipcRenderer.invoke('limyrx:openUrl', url),

  openLogs: (): Promise<void> => ipcRenderer.invoke('limyrx:openLogs'),
  getSystemInfo: () => ipcRenderer.invoke('limyrx:getSystemInfo'),

  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  windowClose: () => ipcRenderer.send('window:close')
}

contextBridge.exposeInMainWorld('limyrx', api)
