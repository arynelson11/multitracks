import { GUIDE_COPY } from '../../toolsCopy'
import type { ToolPanelProps } from '../contracts'
import { PanelFrame } from './PanelFrame'

export function GuidePanel({ tool, onClose }: ToolPanelProps) {
  return <PanelFrame tool={tool} title={GUIDE_COPY.title} onClose={onClose}>{null}</PanelFrame>
}
