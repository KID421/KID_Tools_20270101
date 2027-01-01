// 從 Supabase 專案 Settings > API Keys 複製。publishable（anon）key 可以公開，資料由資料庫權限保護。
// 兩個都留空時，資料只存在這台裝置。
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'https://kylaxtwtbmgredohxiac.supabase.co'
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'sb_publishable_d9ZIKxD3bL6tFupOjKjStQ_0MEfr9CM'
