import type { FilmFilterId } from "@/lib/filmFilters"
import type { PhotoboothLayout } from "@/lib/photobooth"
import { getSupabase } from "@/lib/supabase"

export type SaveStripMetadata = {
  templateId: string
  templateName: string
  layout: PhotoboothLayout
  shotCount: number
  caption: string
  filmFilter: FilmFilterId
  dateStamp: string
}

export function buildStripViewerUrl(stripId: string): string {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin)
  base.searchParams.set("strip", stripId)
  return base.toString()
}

const MONTH_INDEX: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
}

/** Folder prefix for `photobooth-strips` uploads (YYYY-MM-DD). */
export function stripUploadDateFolder(dateStamp: string): string {
  const trimmed = dateStamp.trim()
  const match = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/)
  if (match) {
    const day = match[1]!.padStart(2, "0")
    const month = MONTH_INDEX[match[2]!.toLowerCase().slice(0, 3)]
    const year = match[3]!
    if (month) return `${year}-${month}-${day}`
  }
  const parsed = Date.parse(trimmed)
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10)
  }
  return new Date().toISOString().slice(0, 10)
}

export function buildStripStoragePath(stripId: string, dateStamp: string): string {
  return `${stripUploadDateFolder(dateStamp)}/${stripId}.png`
}

export async function saveStripAndGetShareUrl(blob: Blob, meta: SaveStripMetadata): Promise<string> {
  const supabase = getSupabase()
  const id = crypto.randomUUID()
  const objectPath = buildStripStoragePath(id, meta.dateStamp)

  const { error: uploadError } = await supabase.storage.from("photobooth-strips").upload(objectPath, blob, {
    cacheControl: "3600",
    contentType: "image/png",
    upsert: false,
  })
  if (uploadError) throw uploadError

  const {
    data: { publicUrl },
  } = supabase.storage.from("photobooth-strips").getPublicUrl(objectPath)

  const { error: insertError } = await supabase.from("photobooth_strips").insert({
    id,
    image_url: publicUrl,
    template_id: meta.templateId,
    template_name: meta.templateName,
    layout: meta.layout,
    shot_count: meta.shotCount,
    caption: meta.caption,
    film_filter: meta.filmFilter,
    date_stamp: meta.dateStamp,
  })
  if (insertError) throw insertError

  return buildStripViewerUrl(id)
}

export async function fetchPhotoboothStripById(stripId: string) {
  const supabase = getSupabase()
  const { data, error } = await supabase.from("photobooth_strips").select("*").eq("id", stripId).maybeSingle()
  if (error) throw error
  return data
}