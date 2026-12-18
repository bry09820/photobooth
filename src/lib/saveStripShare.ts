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

export async function saveStripAndGetShareUrl(blob: Blob, meta: SaveStripMetadata): Promise<string> {
  const supabase = getSupabase()
  const id = crypto.randomUUID()
  const objectPath = `${id}.png`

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