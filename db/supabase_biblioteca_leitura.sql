-- Biblioteca na nuvem: cada pessoa lê o catálogo da plataforma e as próprias músicas.
-- Entrada de 2026-12-20 no PLAYBACK_STUDIO_FATOS.md.
--
-- Antes: songs_public_read e stems_public_read (db/supabase-migration.sql) deixavam
-- qualquer visitante, até sem login, ler todas as músicas e os endereços de todas as
-- faixas, inclusive as músicas particulares. A aba "Minhas Músicas" só filtrava na tela.
-- Depois: sem login não lê nada; com login lê is_global e as dele; o admin lê tudo
-- (songs_admin_write e stems_admin_write já valem pra leitura); o servidor (service_role)
-- não passa por estas regras. Escrita não muda.
--
-- Pode rodar de novo sem problema. Não apaga nem altera nenhuma música.

begin;
set local lock_timeout = '5s';

drop policy if exists songs_public_read on public.songs;
drop policy if exists songs_read_allowed on public.songs;
create policy songs_read_allowed on public.songs for select to authenticated
  using (is_global is true or user_id = (select auth.uid()));

-- A faixa segue a música dela: a consulta abaixo já passa pela regra de songs.
drop policy if exists stems_public_read on public.stems;
drop policy if exists stems_read_allowed on public.stems;
create policy stems_read_allowed on public.stems for select to authenticated
  using (exists (select 1 from public.songs s where s.id = stems.song_id));

commit;

-- Conferência: 4 linhas, e nenhuma com "anon" em roles.
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public' and tablename in ('songs', 'stems')
order by tablename, policyname;

-- PRA VOLTAR COMO ERA (só se a Biblioteca parar de abrir):
--   begin;
--   drop policy if exists songs_read_allowed on public.songs;
--   drop policy if exists stems_read_allowed on public.stems;
--   create policy songs_public_read on public.songs for select to anon, authenticated using (true);
--   create policy stems_public_read on public.stems for select to anon, authenticated using (true);
--   commit;
