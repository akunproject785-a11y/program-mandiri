import fs from 'fs'
import path from 'path'
import { PrismaClient } from '@prisma/client'

/**
 * Fallback pembaca .env langsung:
 * Lingkungan hosting/sandbox bisa saja menyuntikkan DATABASE_URL lama (mis. file: SQLite)
 * yang meng-override .env. Prisma membutuhkan URL postgres://, jadi bila nilai env
 * bukan postgresql://, baca langsung dari file .env proyek.
 */
function readEnvValue(key: string): string | undefined {
  // .env.local diprioritaskan: file .env bisa di-rewrite oleh bootstrap sandbox
  for (const file of ['.env.local', '.env']) {
    try {
      const content = fs.readFileSync(path.join(process.cwd(), file), 'utf8')
      for (const line of content.split(/\r?\n/)) {
        const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
        if (m && m[1] === key) {
          const raw = m[2]
          const unquoted = raw.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')
          if (unquoted.length > 0) return unquoted
        }
      }
    } catch {
      // file tidak ada — coba berikutnya
    }
  }
  return undefined
}

function resolveDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL
  if (fromEnv && /^postgres(ql)?:\/\//.test(fromEnv)) return fromEnv
  const fromFile = readEnvValue('DATABASE_URL')
  if (fromFile) {
    process.env.DATABASE_URL = fromFile // turunkan juga agar konsisten untuk library lain
    return fromFile
  }
  return fromEnv ?? ''
}

const noOpDelegate = {
  findMany: async () => [],
  findFirst: async () => null,
  findUnique: async () => null,
  count: async () => 0,
  aggregate: async () => ({ _count: 0, _avg: {}, _sum: {}, _min: {}, _max: {} }),
  groupBy: async () => [],
  create: async (d: { data?: unknown }) => d?.data ?? {},
  createMany: async () => ({ count: 0 }),
  update: async (d: { data?: unknown }) => d?.data ?? {},
  updateMany: async () => ({ count: 0 }),
  upsert: async (d: { create?: unknown; update?: unknown }) => d?.create ?? d?.update ?? {},
  delete: async () => ({}),
  deleteMany: async () => ({ count: 0 }),
}

function isDbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const name = (err as { name?: string }).name ?? ''
  const code = (err as { code?: string }).code ?? ''
  const msg = (err as { message?: string }).message ?? ''
  if (name === 'PrismaClientInitializationError' || name === 'PrismaClientRustPanicError') {
    return true
  }
  if (/^P10\d{2}$/.test(code)) return true
  return /can't reach database server|econnrefused|etimedout|enotfound|ehostunreach|enetunreach|connection timed out|socket|error parsing connection string|provided database string is invalid/i.test(
    msg
  )
}

function createMockPrisma(): PrismaClient {
  console.warn('[AI Studio] Database not connected — using mock')
  const proxy: PrismaClient = new Proxy({} as PrismaClient, {
    get: (_target, prop) => {
      if (prop === 'then') return undefined
      if (prop === '$transaction') {
        return async (arg: unknown) => {
          if (typeof arg === 'function') return arg(proxy)
          if (Array.isArray(arg)) return Promise.all(arg)
          return []
        }
      }
      if (prop === '$queryRaw' || prop === '$queryRawUnsafe') return async () => []
      if (prop === '$executeRaw' || prop === '$executeRawUnsafe') return async () => 0
      if (prop === '$connect' || prop === '$disconnect') return async () => {}
      return noOpDelegate
    },
  })
  return proxy
}

function wrapPrismaWithFallback(client: PrismaClient): PrismaClient {
  let dbOffline = false
  const mock = createMockPrisma()

  const proxy: PrismaClient = new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === 'then') return undefined
      if (dbOffline) {
        return Reflect.get(mock, prop)
      }
      const orig = Reflect.get(target, prop, receiver)
      if (prop === '$transaction') {
        return async (arg: unknown) => {
          if (dbOffline) return (Reflect.get(mock, '$transaction') as (a: unknown) => Promise<unknown>)(arg)
          try {
            return await (orig as (a: unknown) => Promise<unknown>).call(target, arg)
          } catch (err) {
            if (isDbConnectionError(err)) {
              dbOffline = true
              console.warn('[AI Studio] Database unreachable — switching to mock')
              return (Reflect.get(mock, '$transaction') as (a: unknown) => Promise<unknown>)(arg)
            }
            throw err
          }
        }
      }
      if (typeof orig === 'function') {
        return (...args: unknown[]) => {
          try {
            const res = (orig as (...a: unknown[]) => unknown).apply(target, args)
            if (res && typeof (res as Promise<unknown>).then === 'function') {
              return (res as Promise<unknown>).catch((err) => {
                if (isDbConnectionError(err)) {
                  dbOffline = true
                  console.warn('[AI Studio] Database unreachable — switching to mock')
                  const fallbackFn = Reflect.get(mock, prop)
                  if (typeof fallbackFn === 'function') return fallbackFn(...args)
                  return null
                }
                throw err
              })
            }
            return res
          } catch (err) {
            if (isDbConnectionError(err)) {
              dbOffline = true
              console.warn('[AI Studio] Database unreachable — switching to mock')
              const fallbackFn = Reflect.get(mock, prop)
              if (typeof fallbackFn === 'function') return fallbackFn(...args)
              return null
            }
            throw err
          }
        }
      }
      if (orig && typeof orig === 'object') {
        return new Proxy(orig, {
          get(delegateTarget, methodProp, delegateReceiver) {
            const fn = Reflect.get(delegateTarget, methodProp, delegateReceiver)
            if (typeof fn !== 'function') return fn
            return async (...args: unknown[]) => {
              const fallback = (noOpDelegate as Record<string | symbol, (...a: unknown[]) => Promise<unknown>>)[
                methodProp
              ]
              if (dbOffline) {
                return fallback ? fallback(...args) : null
              }
              try {
                return await (fn as (...a: unknown[]) => Promise<unknown>).apply(delegateTarget, args)
              } catch (err) {
                if (isDbConnectionError(err)) {
                  dbOffline = true
                  console.warn('[AI Studio] Database unreachable — switching to mock')
                  return fallback ? fallback(...args) : null
                }
                throw err
              }
            }
          },
        })
      }
      return orig
    },
  })

  return proxy
}

function initPrisma(): PrismaClient {
  const dbUrl = resolveDatabaseUrl()
  if (!dbUrl || !/^postgres(ql)?:\/\//.test(dbUrl)) {
    return createMockPrisma()
  }
  try {
    const client = new PrismaClient({
      datasourceUrl: dbUrl,
      // Logging query hanya di development — di produksi (serverless) hanya error
      log: process.env.NODE_ENV === 'production' ? ['error'] : ['query'],
    })
    return wrapPrismaWithFallback(client)
  } catch {
    return createMockPrisma()
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db = globalForPrisma.prisma ?? initPrisma()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
