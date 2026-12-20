import { CLICK_COPY } from '../../toolsCopy'
import type { ToolPanelProps } from '../contracts'
import { PanelFrame } from './PanelFrame'

export function ClickPanel({ tool, onClose }: ToolPanelProps) {
  return <PanelFrame tool={tool} title={CLICK_COPY.title} onClose={onClose}>{null}</PanelFrame>
}
