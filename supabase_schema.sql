-- ============================================================================
-- KHITAN MASSAL 2026 — SKEMA DATABASE SUPABASE (MODE HYBRID + REALTIME)
-- Jalankan seluruh skrip ini satu kali di Supabase Dashboard -> SQL Editor
-- ============================================================================

create table if not exists public.peserta (
  id text primary key,
  nama_anak text not null default '',
  usia text not null default '',
  nama_ayah text not null default '',
  alamat text not null default '',
  wa text not null default '',
  sumber text not null default 'Online',
  status_wa text not null default 'Belum Dikirim',
  status_kehadiran text not null default 'Belum Hadir',
  no_urut integer,
  jam_datang text not null default '',
  status_tindakan text not null default 'Menunggu',
  berat_badan text not null default '',
  tinggi_badan text not null default '',
  alergi text not null default '',
  penyakit text not null default '',
  pendarahan text not null default '',
  updated_at timestamptz not null default now()
);

-- Indeks untuk query cepat di Live Monitor & Tab Tindakan Medis
create index if not exists idx_peserta_kehadiran_urut
  on public.peserta (status_kehadiran, no_urut);

-- Fungsi Check-in Atomik (Anti Nomor Urut Ganda meski banyak HP scan bersamaan)
create or replace function public.checkin_peserta(p_id text)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_row public.peserta%rowtype;
  v_next_urut integer;
  v_jam_wib text;
begin
  -- Kunci transaksi singkat agar 2 panitia di detik yang sama tidak dapat nomor kembar
  perform pg_advisory_xact_lock(28122026);

  select * into v_row
  from public.peserta
  where id = p_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', format('Peserta dengan ID "%s" tidak ditemukan di database.', p_id)
    );
  end if;

  -- Jika sudah pernah check-in sebelumnya, kembalikan nomor urut yang sudah ada
  if lower(coalesce(v_row.status_kehadiran, '')) = 'hadir' and v_row.no_urut is not null then
    return jsonb_build_object(
      'ok', true,
      'noUrut', v_row.no_urut::text,
      'jamDatang', coalesce(v_row.jam_datang, ''),
      'alreadyCheckedIn', true
    );
  end if;

  select coalesce(max(no_urut), 0) + 1 into v_next_urut
  from public.peserta;

  v_jam_wib := to_char(now() at time zone 'Asia/Jakarta', 'HH24:MI');

  update public.peserta
  set
    status_kehadiran = 'Hadir',
    no_urut = v_next_urut,
    jam_datang = v_jam_wib,
    status_tindakan = case
      when coalesce(status_tindakan, '') in ('Sedang Ditangani', 'Selesai') then status_tindakan
      else 'Menunggu'
    end,
    updated_at = now()
  where id = p_id;

  return jsonb_build_object(
    'ok', true,
    'noUrut', v_next_urut::text,
    'jamDatang', v_jam_wib,
    'alreadyCheckedIn', false
  );
end;
$$;

-- Aktifkan RLS + akses aplikasi (Kartu Publik, Live Monitor, Dashboard Panitia)
alter table public.peserta enable row level security;

drop policy if exists "Allow anon read peserta" on public.peserta;
create policy "Allow anon read peserta"
  on public.peserta for select
  using (true);

drop policy if exists "Allow anon insert peserta" on public.peserta;
create policy "Allow anon insert peserta"
  on public.peserta for insert
  with check (true);

drop policy if exists "Allow anon update peserta" on public.peserta;
create policy "Allow anon update peserta"
  on public.peserta for update
  using (true)
  with check (true);

drop policy if exists "Allow anon delete peserta" on public.peserta;
create policy "Allow anon delete peserta"
  on public.peserta for delete
  using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.peserta to anon, authenticated;
grant execute on function public.checkin_peserta(text) to anon, authenticated;

-- ============================================================================
-- PEMBARUAN PENGATURAN 4 SESI PENANGANAN & WA H-5
-- (Aman dijalankan ulang / idempoten)
-- ============================================================================
alter table public.peserta
  add column if not exists sesi text not null default '',
  add column if not exists status_wa_h5 text not null default 'Belum Dikirim';

create table if not exists public.pengaturan_sesi (
  id text primary key,
  config jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.pengaturan_sesi enable row level security;

drop policy if exists "Allow anon read pengaturan_sesi" on public.pengaturan_sesi;
create policy "Allow anon read pengaturan_sesi"
  on public.pengaturan_sesi for select
  using (true);

drop policy if exists "Allow anon insert pengaturan_sesi" on public.pengaturan_sesi;
create policy "Allow anon insert pengaturan_sesi"
  on public.pengaturan_sesi for insert
  with check (true);

drop policy if exists "Allow anon update pengaturan_sesi" on public.pengaturan_sesi;
create policy "Allow anon update pengaturan_sesi"
  on public.pengaturan_sesi for update
  using (true)
  with check (true);

grant select, insert, update on table public.pengaturan_sesi to anon, authenticated;

-- Aktifkan Supabase Realtime agar Live Monitor TV & Tab Medis update instan (< 1 detik)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'peserta'
  ) then
    alter publication supabase_realtime add table public.peserta;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'pengaturan_sesi'
  ) then
    alter publication supabase_realtime add table public.pengaturan_sesi;
  end if;
end
$$;
