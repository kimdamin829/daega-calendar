import { createClient } from "@supabase/supabase-js";
import type {
  Reservation,
  ReservationInput,
  ReservationPositionUpdate,
} from "@/types/reservation";
import { DEFAULT_PARTY_COUNTS } from "@/lib/partyCounts";
import { getStoreId } from "@/lib/storeId";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

function normalizeReservationRow(row: Reservation): Reservation {
  const startMinutes = row.start_minutes ?? 540;

  return {
    ...row,
    store_id: row.store_id ?? getStoreId(),
    adult_count: row.adult_count ?? DEFAULT_PARTY_COUNTS.adult_count,
    child_count: row.child_count ?? DEFAULT_PARTY_COUNTS.child_count,
    infant_count: row.infant_count ?? DEFAULT_PARTY_COUNTS.infant_count,
    party_separator: row.party_separator ?? null,
    start_minutes: startMinutes,
    duration_minutes: row.duration_minutes ?? 60,
    color: row.color ?? null,
  };
}

/** PostgREST 기본 max-rows. 한 페이지를 넘기면 월말 예약이 잘린다. */
const FETCH_PAGE_SIZE = 1000;
const FETCH_MAX_PAGES = 50;

export async function fetchReservationsInRange(
  start: string,
  end: string,
): Promise<Reservation[]> {
  if (!supabase) return [];

  const rows: Reservation[] = [];
  let from = 0;

  for (let pageIndex = 0; pageIndex < FETCH_MAX_PAGES; pageIndex += 1) {
    const { data, error } = await supabase
      .from("reservations")
      .select("*")
      .eq("store_id", getStoreId())
      .gte("date", start)
      .lte("date", end)
      .order("date")
      .order("start_minutes")
      .order("id")
      .range(from, from + FETCH_PAGE_SIZE - 1);

    if (error) throw error;

    const page = data ?? [];
    if (page.length === 0) {
      return rows.map(normalizeReservationRow);
    }

    if (from > 0 && rows[0]?.id === page[0]?.id) {
      throw new Error("예약 데이터를 이어서 불러오지 못했습니다.");
    }

    rows.push(...page);
    from += page.length;
  }

  throw new Error("예약 데이터를 이어서 불러오지 못했습니다.");
}

export async function createReservation(input: ReservationInput): Promise<Reservation> {
  if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");

  const { data, error } = await supabase
    .from("reservations")
    .insert({ ...input, store_id: getStoreId() })
    .select()
    .single();

  if (error) throw error;
  return normalizeReservationRow(data);
}

export async function updateReservation(
  id: string,
  updates: Partial<ReservationInput & ReservationPositionUpdate>,
): Promise<Reservation> {
  if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");

  const { data, error } = await supabase
    .from("reservations")
    .update(updates)
    .eq("id", id)
    .eq("store_id", getStoreId())
    .select()
    .single();

  if (error) throw error;
  return normalizeReservationRow(data);
}

export async function deleteReservation(id: string): Promise<void> {
  if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");

  const { error } = await supabase
    .from("reservations")
    .delete()
    .eq("id", id)
    .eq("store_id", getStoreId());
  if (error) throw error;
}
