import { H as ImportedHeading } from './team-ui'
// FIXTURE (type13 guard self-test): declared only so the typecheck can read this file.
declare const lookType: Record<string, string>

export const Branch = ({ showNewType }: { showNewType: boolean }) => <p className={showNewType ? `${lookType.heading} ${ImportedHeading}` : /* @look-type-older */ 'font-semibold'}>Heading</p>
