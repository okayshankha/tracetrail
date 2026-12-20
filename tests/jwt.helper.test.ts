import fs from 'fs'
import os from 'os'
import path from 'path'
import jwt from 'jsonwebtoken'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import JWTHelper from '../src/helpers/jwt.helper'

let keyDir: string

beforeAll(() => {
  keyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tracetrail-jwt-test-'))
})

afterAll(() => {
  fs.rmSync(keyDir, { recursive: true, force: true })
})

describe('JWTHelper', () => {
  it('generates, verifies and rejects tokens', () => {
    const helper = new JWTHelper({ KEY_DIR: keyDir })

    const token = helper.GenerateToken()
    const payload = helper.VerifyToken(token)

    expect(payload).not.toBeNull()
    expect(helper.VerifyToken(`${token}tampered`)).toBeNull()
  })

  it('defaults token expiry to one day', () => {
    const helper = new JWTHelper({ KEY_DIR: keyDir })
    const token = helper.GenerateToken()
    const decoded = jwt.decode(token) as jwt.JwtPayload

    expect(decoded.exp! - decoded.iat!).toBe(60 * 60 * 24)
  })

  it('persists the auto-generated secret and keys across instances', () => {
    const first = new JWTHelper({ KEY_DIR: keyDir })
    const token = first.GenerateToken()

    const second = new JWTHelper({ KEY_DIR: keyDir })

    expect(second.VerifyToken(token)).not.toBeNull()
    expect(fs.existsSync(path.join(keyDir, 'jwt.secret'))).toBe(true)
    expect(fs.existsSync(path.join(keyDir, 'rsa'))).toBe(true)
    expect(fs.existsSync(path.join(keyDir, 'rsa.pub'))).toBe(true)
  })

  it('regenerates keys when the configured secret changes', () => {
    const first = new JWTHelper({
      KEY_DIR: keyDir,
      SECRET_KEY: 'secret-one',
    })
    const token = first.GenerateToken()

    const second = new JWTHelper({
      KEY_DIR: keyDir,
      SECRET_KEY: 'secret-two',
    })

    expect(second.VerifyToken(token)).toBeNull()
    expect(second.VerifyToken(second.GenerateToken())).not.toBeNull()
  })
})
