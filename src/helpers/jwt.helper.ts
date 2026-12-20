import { join, resolve } from 'path'
import fs from 'fs'
import os from 'os'
import crypto from 'crypto'
import jwt, { JwtPayload } from 'jsonwebtoken'
import { Logger } from '../core/logger'

export interface IJwtHelperConstructorPayload {
  SECRET_KEY?: string
  JWT_EXPIRY_SECS?: number
  KEY_DIR?: string
}

const DEFAULT_JWT_EXPIRY_SECS = 60 * 60 * 24

function EnsureKeyDirectory(keyDir: string) {
  if (!fs.existsSync(keyDir)) {
    fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 })
  }
  try {
    fs.chmodSync(keyDir, 0o700)
  } catch {
    // Best effort on platforms that do not support chmod
  }
}

function LoadOrCreateSecret(keyDir: string): string {
  EnsureKeyDirectory(keyDir)
  const secretPath = join(keyDir, 'jwt.secret')

  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, 'utf8').trim()
  }

  const secret = crypto.randomBytes(32).toString('hex')
  try {
    fs.writeFileSync(secretPath, secret, { flag: 'wx', mode: 0o600 })
    return secret
  } catch (error: any) {
    if (error?.code === 'EEXIST') {
      return fs.readFileSync(secretPath, 'utf8').trim()
    }
    throw error
  }
}

export default class JWTHelper {
  private SECRET_KEY: string
  private JWT_EXPIRY_SECS: number
  private keyDir: string
  private publicKeyPath: string
  private privateKeyPath: string
  private publicKey: Buffer
  private privateKey: Buffer

  constructor({
    SECRET_KEY,
    JWT_EXPIRY_SECS = DEFAULT_JWT_EXPIRY_SECS,
    KEY_DIR,
  }: IJwtHelperConstructorPayload) {
    this.keyDir =
      KEY_DIR ||
      process.env.TRACETRAIL_KEY_DIR ||
      resolve(os.homedir(), '.tracetrail', 'keys')
    this.publicKeyPath = resolve(this.keyDir, 'rsa.pub')
    this.privateKeyPath = resolve(this.keyDir, 'rsa')
    this.SECRET_KEY = SECRET_KEY || LoadOrCreateSecret(this.keyDir)
    this.JWT_EXPIRY_SECS = JWT_EXPIRY_SECS
    this.EnsureKeys()
    this.publicKey = fs.readFileSync(this.publicKeyPath)
    this.privateKey = fs.readFileSync(this.privateKeyPath)
  }

  /**
   * Verify the token with rsa public key.
   * @param {string} token
   * @returns string | JwtPayload
   */
  VerifyToken(token: string): JwtPayload | null {
    try {
      return jwt.verify(token, this.publicKey, {
        algorithms: ['RS256'],
      }) as JwtPayload
    } catch {
      return null
    }
  }

  /**
   * Create a signed JWT with the rsa private key.
   * @returns token
   */
  GenerateToken(): string {
    return jwt.sign(
      { key: crypto.randomBytes(16).toString('hex') },
      { key: this.privateKey, passphrase: this.SECRET_KEY },
      {
        algorithm: 'RS256',
        expiresIn: this.JWT_EXPIRY_SECS,
      },
    )
  }

  /**
   * Generates RSA Key Pairs for JWT authentication.
   * Keys are reused across restarts. They are regenerated only when missing
   * or when they cannot be decrypted with the configured SECRET_KEY.
   */
  private EnsureKeys(retryCount = 0): void {
    try {
      EnsureKeyDirectory(this.keyDir)

      if (!this.SECRET_KEY) {
        throw new Error('JWT_SECRET is not defined.')
      }

      const bothKeysExist =
        fs.existsSync(this.publicKeyPath) && fs.existsSync(this.privateKeyPath)

      if (
        bothKeysExist &&
        VerifyExistingRSA(this.SECRET_KEY, this.privateKeyPath)
      ) {
        return
      }

      if (bothKeysExist) {
        Logger.warn(
          'Existing RSA key-pair could not be decrypted with the configured SECRET_KEY. Regenerating key-pair.',
        )
      }

      for (const keyPath of [this.publicKeyPath, this.privateKeyPath]) {
        if (fs.existsSync(keyPath)) {
          fs.unlinkSync(keyPath)
        }
      }

      const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: {
          type: 'spki',
          format: 'pem',
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem',
          cipher: 'aes-256-cbc',
          passphrase: this.SECRET_KEY,
        },
      })

      fs.writeFileSync(this.publicKeyPath, publicKey, {
        flag: 'wx',
        mode: 0o600,
      })
      fs.writeFileSync(this.privateKeyPath, privateKey, {
        flag: 'wx',
        mode: 0o600,
      })

      try {
        fs.chmodSync(this.publicKeyPath, 0o600)
        fs.chmodSync(this.privateKeyPath, 0o600)
      } catch {
        // Best effort on platforms that do not support chmod
      }

      Logger.warn(
        "New RSA key-pair has been generated. Don't worry, no action is needed from your end.",
      )
    } catch (error) {
      if (retryCount < 5) {
        this.EnsureKeys(++retryCount)
        return
      }
      Logger.error(error)
      throw error
    }
  }
}

function VerifyExistingRSA(passphrase: string, privateKeyPath: string) {
  try {
    if (!fs.existsSync(privateKeyPath)) {
      return false
    }

    const encryptedPrivateKey = fs.readFileSync(privateKeyPath).toString()

    // Attempt to decrypt the private key with the passphrase
    crypto.createPrivateKey({
      key: encryptedPrivateKey,
      format: 'pem',
      passphrase,
    })

    return true
  } catch {
    // If decryption fails, the passphrase is not valid
    return false
  }
}
