// Ajudante dos testes: a tabela `user_separations` de mentira, com o que importa dela. Só o dono lê e grava, e
// o `updated_at` anda sozinho a cada mudança (o gatilho do banco). Não entra no app.
import type { SavedSeparation } from '../useSeparationLibrary'

export type Row = { id: string; user_id: string; updated_at?: string; [k: string]: unknown }
type Reply = { data: unknown; error: { message: string } | null }

const wait = (ms: number) => (ms > 0 ? new Promise<void>((ok) => setTimeout(ok, ms)) : Promise.resolve())

export class FakeSeparationTable {
  rows: Row[] = []
  /** O que chegou no banco, na ordem: "cria sep_1", "muda sep_1", "exclui sep_1". */
  log: string[] = []
  /** Quanto cada ida ao banco demora, em ms: a metade pra chegar, a outra pra voltar. */
  delay = { read: 0, write: 0, remove: 0 }
  offline = false
  /** A cada leitura de quem vai gravar, a próxima destas roda antes da gravação: outra tela no meio. */
  between: (() => void)[] = []
  private clock = 0

  reset(): void {
    this.rows = []
    this.log = []
    this.delay = { read: 0, write: 0, remove: 0 }
    this.offline = false
    this.between = []
  }
  put(row: Row): void {
    this.rows = [...this.rows.filter((r) => r.id !== row.id), { ...structuredClone(row), updated_at: this.stamp() }]
  }
  /** Guarda a separação como o app guarda. */
  save(s: SavedSeparation, user = 'u1'): void {
    this.put({
      id: s.id, user_id: user, song_name: s.songName, artist: s.artist, bpm: s.bpm, song_key: s.songKey,
      stems: s.stems, voice_cues: s.voiceCues, created_at: new Date(s.createdAt).toISOString(),
    })
  }
  has(id: string): boolean { return this.rows.some((r) => r.id === id) }
  get(id: string): Row & { stems: SavedSeparation['stems']; voice_cues: SavedSeparation['voiceCues'] } {
    const row = this.rows.find((r) => r.id === id)
    if (!row) throw new Error(`não há ${id} na tabela`)
    return row as ReturnType<FakeSeparationTable['get']>
  }
  private stamp(): string { return `t${String(++this.clock).padStart(6, '0')}` }

  /** Entra no lugar do `supabase.from`. */
  readonly from = () => {
    const filters: Record<string, unknown> = {}
    const mine = () => this.rows.filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v))
    let patch: Record<string, unknown> | null = null
    const trip = async (half: number, work: () => unknown): Promise<Reply> => {
      await wait(half)
      if (this.offline) return { data: null, error: { message: 'Failed to fetch' } }
      const data = work()
      await wait(half)
      return { data, error: null }
    }
    const change = () => trip(this.delay.write / 2, () => mine().map((r) => {
      this.put({ ...r, ...patch })
      this.log.push(`muda ${r.id}`)
      return { id: r.id }
    }))
    const remove = () => trip(this.delay.remove / 2, () => mine().map((r) => {
      this.rows = this.rows.filter((x) => x.id !== r.id)
      this.log.push(`exclui ${r.id}`)
      return { id: r.id }
    }))
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filters[k] = v; return q },
      order: () => trip(this.delay.read / 2, () => structuredClone(mine())),
      maybeSingle: async () => {
        const reply = await trip(this.delay.read / 2, () => structuredClone(mine()[0] ?? null))
        this.between.shift()?.()
        return reply
      },
      update: (p: Record<string, unknown>) => { patch = p; return q },
      delete: () => q,
      upsert: (rows: Row | Row[]) => trip(this.delay.write / 2, () => {
        for (const r of Array.isArray(rows) ? rows : [rows]) { this.put(r); this.log.push(`cria ${r.id}`) }
        return null
      }),
      // `await` na consulta: o `update` e o `delete` chegam aqui.
      then: (ok: (r: Reply) => unknown, no?: (e: unknown) => unknown) => (patch ? change() : remove()).then(ok, no),
    }
    return q
  }
}

/** A tabela do arquivo de teste (cada arquivo tem a dele). */
export const separationTable = new FakeSeparationTable()
