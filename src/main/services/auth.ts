import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Account, DeviceCodeInfo } from '../../shared/types'
import { delay, postForm } from './net'
import { accountFile } from './paths'

/**
 * The official Minecraft launcher's public "title" client id. It is not tied to
 * an Azure tenant, so it only works with the legacy Live device-code endpoints
 * (the v2 consumers endpoint answers AADSTS700016).
 */
const TITLE_CLIENT_ID = '00000000402b5328'
const TITLE_SCOPE = 'service::user.auth.xboxlive.com::MBI_SSL'

type AuthEndpoints = {
  deviceCodeUrl: string
  tokenUrl: string
  scope: string
  legacy: boolean
}

function endpoints(clientId: string): AuthEndpoints {
  const id = clientId.trim()
  const isAzureApp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  if (id && isAzureApp) {
    return {
      deviceCodeUrl: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode',
      tokenUrl: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
      scope: 'XboxLive.signin offline_access',
      legacy: false
    }
  }
  return {
    deviceCodeUrl: 'https://login.live.com/oauth20_connect.srf',
    tokenUrl: 'https://login.live.com/oauth20_token.srf',
    scope: TITLE_SCOPE,
    legacy: true
  }
}

type DeviceCodeResponse = {
  user_code: string
  device_code: string
  verification_uri: string
  expires_in: number
  interval?: number
  message?: string
}

type MsTokenResponse = {
  access_token: string
  refresh_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

type XblResponse = {
  Token: string
  DisplayClaims: { xui: Array<{ uhs: string }> }
}

type XstsError = {
  XErr?: number
  Message?: string
}

type McLoginResponse = {
  access_token: string
  expires_in: number
  username?: string
}

type McProfileResponse = {
  id: string
  name: string
  skins?: Array<{ url: string; state?: string }>
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthError'
  }
}

export function loadAccount(): Account | null {
  try {
    if (!fs.existsSync(accountFile())) return null
    const parsed = JSON.parse(fs.readFileSync(accountFile(), 'utf8')) as Account
    if (!parsed?.uuid || !parsed?.name || !parsed?.accessToken) return null
    return parsed
  } catch {
    return null
  }
}

export function saveAccount(account: Account): void {
  fs.mkdirSync(path.dirname(accountFile()), { recursive: true })
  fs.writeFileSync(accountFile(), JSON.stringify(account, null, 2), 'utf8')
}

export function clearAccount(): void {
  try {
    fs.rmSync(accountFile(), { force: true })
  } catch {
    // ignore
  }
}

/**
 * Minecraft's standard offline UUID: UUID.nameUUIDFromBytes("OfflinePlayer:" + name).
 * Java's nameUUIDFromBytes is MD5 with the version (3) and variant bits forced.
 */
export function offlineUuid(name: string): string {
  const hash = crypto.createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest()
  hash[6] = (hash[6] & 0x0f) | 0x30
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = hash.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Creates a local session for a typed name, with no Microsoft login required. */
export function loginOffline(rawName: string): Account {
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  if (!name) throw new AuthError('Enter a name to play offline.')
  if (name.length > 16) throw new AuthError('Your name must be 16 characters or fewer.')
  if (/[\u0000-\u001f\u007f]/.test(name)) throw new AuthError('Your name contains invalid characters.')

  return {
    uuid: offlineUuid(name),
    name,
    accessToken: crypto.randomBytes(20).toString('hex'),
    // An offline token never expires, so the launcher must not try to refresh it.
    expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 365 * 100,
    offline: true
  }
}

export async function loginWithDeviceCode(
  clientId: string,
  onCode: (info: DeviceCodeInfo) => void,
  signal: AbortSignal
): Promise<Account> {
  const ep = endpoints(clientId)
  const device = await postForm<DeviceCodeResponse & { error?: string; error_description?: string }>(ep.deviceCodeUrl, {
    client_id: clientId.trim() || TITLE_CLIENT_ID,
    scope: ep.scope,
    ...(ep.legacy ? { response_type: 'device_code' } : {})
  })

  if (!device.user_code || !device.device_code) {
    throw new AuthError(device.error_description || 'Microsoft did not return a device code.')
  }

  onCode({
    userCode: device.user_code,
    verificationUri: device.verification_uri,
    message: device.message ?? `Enter ${device.user_code} at ${device.verification_uri}`,
    expiresIn: device.expires_in
  })

  const deadline = Date.now() + device.expires_in * 1000
  let interval = Math.max(2, device.interval ?? 5)

  while (Date.now() < deadline) {
    await delay(interval * 1000, signal)
    const token = await postForm<MsTokenResponse>(ep.tokenUrl, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: clientId.trim() || TITLE_CLIENT_ID,
      device_code: device.device_code
    })

    if (token.access_token) return completeLogin(token)
    switch (token.error) {
      case 'authorization_pending':
        continue
      case 'slow_down':
        interval += 5
        continue
      case 'expired_token':
        throw new AuthError('The login code expired. Please try again.')
      case 'authorization_declined':
        throw new AuthError('The Microsoft login was declined.')
      default:
        throw new AuthError(token.error_description || token.error || 'Microsoft login failed.')
    }
  }

  throw new AuthError('The login code expired. Please try again.')
}

export async function refreshAccount(account: Account, clientId: string, signal?: AbortSignal): Promise<Account> {
  if (!account.refreshToken) throw new AuthError('This account has no refresh token, please sign in again.')
  const ep = endpoints(clientId)
  const token = await postForm<MsTokenResponse>(ep.tokenUrl, {
    grant_type: 'refresh_token',
    client_id: clientId.trim() || TITLE_CLIENT_ID,
    refresh_token: account.refreshToken,
    scope: ep.scope
  })
  if (!token.access_token) {
    throw new AuthError(token.error_description || token.error || 'Could not refresh the Microsoft session.')
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  return completeLogin(token)
}

/** Refreshes when the Minecraft token is close to expiry. */
export async function ensureFresh(account: Account, clientId: string): Promise<Account> {
  if (account.expiresAt - Date.now() > 60_000) return account
  return refreshAccount(account, clientId)
}

async function completeLogin(ms: MsTokenResponse): Promise<Account> {
  const xbl = await xboxAuthenticate(ms.access_token)
  const xsts = await xstsAuthorize(xbl.Token)
  const mc = await minecraftLogin(xsts)
  const profile = await minecraftProfile(mc.access_token)

  return {
    uuid: profile.id,
    name: profile.name,
    accessToken: mc.access_token,
    refreshToken: ms.refresh_token,
    expiresAt: Date.now() + (mc.expires_in ?? 86_400) * 1000,
    skin: profile.skins?.find((s) => s.state === 'ACTIVE')?.url ?? profile.skins?.[0]?.url
  }
}

async function xboxAuthenticate(msAccessToken: string): Promise<XblResponse> {
  const res = await fetch('https://user.auth.xboxlive.com/user/authenticate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: `d=${msAccessToken}`
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT'
    })
  })
  if (!res.ok) throw new AuthError('Xbox Live rejected the Microsoft token.')
  return (await res.json()) as XblResponse
}

async function xstsAuthorize(xblToken: string): Promise<{ token: string; uhs: string }> {
  const res = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: { SandboxId: 'RETAIL', UserTokens: [xblToken] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    })
  })

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as XstsError
    throw new AuthError(xstsMessage(body))
  }

  const data = (await res.json()) as XblResponse
  const uhs = data.DisplayClaims?.xui?.[0]?.uhs
  if (!data.Token || !uhs) throw new AuthError('Xbox Live returned an incomplete token.')
  return { token: data.Token, uhs }
}

function xstsMessage(error: XstsError): string {
  switch (error.XErr) {
    case 2148916233:
      return 'This Microsoft account has no Xbox profile. Create one at xbox.com, then try again.'
    case 2148916235:
      return 'Xbox Live is not available in this account’s country.'
    case 2148916238:
      return 'This is a child account. An adult must add it to a Microsoft family group first.'
    default:
      return error.Message || 'Xbox Live authorization failed.'
  }
}

async function minecraftLogin(xsts: { token: string; uhs: string }): Promise<McLoginResponse> {
  const res = await fetch('https://api.minecraftservices.com/authentication/login_with_xbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ identityToken: `XBL3.0 x=${xsts.uhs};${xsts.token}` })
  })
  if (!res.ok) throw new AuthError('Minecraft rejected the Xbox session. Does this account own the game?')
  return (await res.json()) as McLoginResponse
}

async function minecraftProfile(accessToken: string): Promise<McProfileResponse> {
  const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
  })
  if (res.status === 404) {
    throw new AuthError('This account does not own Minecraft: Java Edition.')
  }
  if (!res.ok) throw new AuthError('Could not read the Minecraft profile for this account.')
  return (await res.json()) as McProfileResponse
}
