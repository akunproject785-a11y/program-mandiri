'use client'

import { createBrowserClient } from '@supabase/ssr'

/**
 * Client Supabase sisi browser — dipakai untuk Realtime (subscribe perubahan
 * tabel Setoran). Sesi diambil dari cookie yang dikelola server + middleware.
 */
export function createSupabaseBrowserClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    const noopChannel = {
      on: () => noopChannel,
      subscribe: () => noopChannel,
    }
    return {
      channel: () => noopChannel,
      removeChannel: () => Promise.resolve('ok'),
    } as unknown as ReturnType<typeof createBrowserClient>
  }

  return createBrowserClient(supabaseUrl, supabaseAnonKey)
}
