import { useState } from 'react'
import type React from 'react'
import { isSelfLoop } from '../../../lib/sectionArm'
import type { StageActions, StageClock, StageView } from '../../../lib/stageContracts'
import { Segmented, cx } from '../../ui'
import { endModeOptions } from '../endModes'
import { Icon } from '../icons'
import { MeterEditor } from '../MeterEditor'
import { RepeatControls } from '../RepeatControls'
import { SectionEditArea } from '../SectionEditArea'
import { SectionPads } from '../SectionPads'
import type { StageLayout } from '../stageKeys'
import { WaveformSections } from '../WaveformSections'

export interface PocketDeckProps {
  view: StageView; actions: StageActions; clock: StageClock; peaks: Float32Array | null; barLines: number[] | null
  adminTools: React.ReactNode
  layout: Exclude<StageLayout, 'mesa'>
}

const NO_SECTIONS = 'Esta música ainda não tem seções. Marque no EDITAR.'
const BOX = 'inline-flex min-h-ps-touch shrink-0 items-center justify-center gap-2 rounded-ps-lg bg-ps-s1 px-3 text-ps-sm font-extrabold tracking-[0.06em] whitespace-nowrap text-ps-bone inset-ring inset-ring-ps-line select-none transition-[box-shadow,transform] duration-150 hover:inset-ring-ps-line-2 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or compact:px-2'
const ARROW = 'grid min-h-ps-touch min-w-ps-touch place-items-center text-ps-bone transition-colors duration-150 active:bg-ps-s3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or disabled:pointer-events-none disabled:opacity-35'
// A onda: 44 px dela são a régua, que é onde se arrasta pra buscar, e o resto (44 px ou mais) arma no toque.
const WAVE: Record<PocketDeckProps['layout'], string> = {
  bolso: 'h-[clamp(88px,14dvh,132px)]', deitado: 'sticky top-0 h-[104px]', pilha: 'h-[clamp(112px,12dvh,160px)]', lado: 'h-[clamp(96px,16dvh,132px)]',
}

/**
 * As seções no palco de bolso: a onda da mesa, a botoeira em grade (ou a barra do EDITAR, com o compasso e as
 * ferramentas do admin) e, numa fileira só onde há largura, o REPETIR, o ◂ SEÇÃO ▸, o fim da música, os tempos da
 * pré-contagem e o Metrônomo. No celular é a primeira aba; no iPad em pé e na janela larga fica sempre à vista.
 */
export function PocketDeck({ view, actions, clock, peaks, barLines, adminTools, layout }: PocketDeckProps) {
  const { song, sections, currentSection, intent, gates, precount, editMode } = view
  const [meterOpen, setMeterOpen] = useState(false)
  const noSections = gates.sections && sections.length === 0
  const signature = view.grid?.signature ?? song?.signature ?? null
  const phone = layout === 'bolso' || layout === 'deitado'
  return (
    <div data-pocket-deck="" className={cx('flex flex-col gap-2.5', layout === 'deitado' && 'grid grid-cols-2 items-start gap-x-3', phone && 'pb-1.5')}>
      {/* Em 320 x 454 só cabe uma das duas: as seções vêm primeiro. */}
      <div data-stage-wave="" className={cx('shrink-0', WAVE[layout], layout === 'bolso' && '[@media(max-height:499.98px)]:order-last')}>
        <WaveformSections
          peaks={peaks} duration={song?.duration ?? 0} sections={sections} currentSection={currentSection} isPlaying={view.isPlaying}
          intent={intent} loopOn={isSelfLoop(intent, currentSection)} barLines={barLines} sectionsAllowed={gates.sections}
          clock={clock} onTapSection={(i) => actions.tapSection(i)} onSeek={(t) => actions.seek(t)} names={layout === 'pilha'}
        />
      </div>

      <div className={cx('flex min-w-0 flex-col gap-2.5', layout === 'deitado' && 'col-start-2 row-span-3 row-start-1')}>
        {editMode ? (
          <>
            <SectionEditArea key={song?.id ?? ''} view={view} actions={actions} adminTools={adminTools} flush />
            <button type="button" aria-expanded={meterOpen} onClick={() => setMeterOpen((o) => !o)} className={cx(BOX, 'self-start')}>
              COMPASSO{signature && <span className="ps-num text-ps-or">{signature}</span>}<Icon name="chd" className={cx('size-4 text-ps-mut', meterOpen && 'rotate-180')} />
            </button>
            {meterOpen && (
              <MeterEditor
                grid={view.grid} songBpm={song?.bpm ?? null} busy={view.isReadingGrid} hasClickChannel={view.click.channelId !== null}
                onChange={(sig, countEvery) => actions.setMeter(sig, countEvery)} onRedetect={() => actions.redetectMeter()} onClose={() => setMeterOpen(false)}
              />
            )}
          </>
        ) : (
          <SectionPads
            wrap sections={sections} currentSection={currentSection} intent={intent} transition={view.transition} isPlaying={view.isPlaying}
            landed={view.landed} gates={gates} clock={clock} onTap={(i) => actions.tapSection(i)} onUpgrade={() => actions.openUpgrade()}
            songId={song?.id ?? null} hasGrid={view.grid !== null}
          />
        )}
      </div>

      <div data-pocket-flow="" className="flex min-w-0 flex-wrap items-end justify-between gap-2">
        <RepeatControls
          sections={sections} currentSection={currentSection} intent={intent} gates={gates}
          onArmRepeat={(plays) => actions.armRepeat(plays)} onToggleLoop={() => actions.toggleLoop()} onUpgrade={() => actions.openUpgrade()}
        />
        <div role="group" aria-label="Seção" title={noSections ? NO_SECTIONS : undefined} className="flex shrink-0 items-center overflow-hidden rounded-ps-lg bg-ps-s1 inset-ring inset-ring-ps-line">
          <button type="button" aria-label="Armar seção anterior" title="Arma a seção anterior" disabled={noSections} onClick={() => actions.stepSection(-1)} className={ARROW}><Icon name="chl" /></button>
          <button type="button" aria-label="Armar seção seguinte" title="Arma a seção seguinte" disabled={noSections} onClick={() => actions.stepSection(1)} className={cx(ARROW, 'shadow-[inset_1px_0_0_var(--color-ps-line)]')}><Icon name="chr" /></button>
        </div>
        <div data-tour="modos" className="flex shrink-0 flex-col gap-[5px]">
          <span className="ps-label leading-none">Fim da música</span>
          <Segmented aria-label="Fim da música" options={endModeOptions(gates)} value={view.endMode} onChange={actions.setEndMode} className="[&>button]:min-w-ps-touch [&>button]:px-2" />
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" aria-label={`Tempos da pré-contagem: ${precount.beats}`} title="Tempos da pré-contagem (toque pra trocar)" onClick={actions.cyclePrecountBeats} className={BOX}>
            PRÉ <span className="ps-num text-ps-md leading-none text-ps-or">{precount.beats}</span>
          </button>
          <button type="button" data-tour="metronomo" aria-label="Metrônomo" title="Metrônomo (abre a janela do click)" onClick={actions.openMetronome} className={BOX}>
            <Icon name="metro" className="size-[18px] text-ps-mut compact:hidden" />METRÔNOMO
          </button>
        </div>
      </div>

      {phone && song?.nextName && (
        <p className={cx('flex flex-wrap items-baseline gap-x-2 text-ps-base leading-snug text-ps-bone/85', layout === 'deitado' && 'col-span-2')}>
          <small className="text-ps-micro font-extrabold tracking-[0.14em] text-ps-mut">A SEGUIR</small>{song.nextName}
        </p>
      )}
    </div>
  )
}
