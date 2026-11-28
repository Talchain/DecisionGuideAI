/** "Ask Olumi about this" for every tool (P5, Paul 28 Nov): opens the composer about the tool's explicit subject (or explicitly none), never the live selection. */
import { controls } from '../../../styles/controls'
import { CHECK_WORDS } from '../../check/words'
import { askAbout } from '../../ViewChat'

export function AskAbout({ target, draft }: { target: string | null; draft?: string }) {
  return (
    <button type="button" className={`${controls.quietAction} justify-self-start`}
      onClick={() => askAbout(target, draft)}>{CHECK_WORDS.ask}</button>
  )
}
