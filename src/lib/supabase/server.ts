import 'server-only'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

/**
 * Client Supabase terikat cookie untuk Route Handler / Server Component.
 * Dipakai untuk verifikasi sesi (getUser) dan signInWithPassword server-side.
 * setAll dibungkus try-catch: pada Server Component cookie tidak boleh ditulis,
 * refresh token tetap ditangani middleware.
 */
export async function createSupabaseServerClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('[AI Studio] Supabase not connected — using mock auth client')
    return {
      auth: {
        getUser: async () => ({ data: { user: null }, error: null }),
        signInWithPassword: async () => ({
          data: { user: null, session: null },
          error: { message: 'Layanan autentikasi belum dikonfigurasi' },
        }),
        signOut: async () => ({ error: null }),
        updateUser: async () => ({
          data: { user: null },
          error: { message: 'Layanan autentikasi belum dikonfigurasi' },
        }),
      },
    } as unknown as ReturnType<typeof createServerClient>
  }

  const cookieStore = await cookies()

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Dipanggil dari Server Component — abaikan; middleware yang men-set.
        }
      },
    },
  })
}
