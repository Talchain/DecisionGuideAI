// FIXTURE (type13 guard self-test): names below are declared only so the typecheck can read this file.
declare const lookType: Record<string, string>
declare const typo: (...parts: unknown[]) => string
declare const TYPE: Record<string, string>
export const approved600 = <h2 className={lookType.heading}>Heading</h2>
export const raw600 = <h2 className={`${lookType.body} font-semibold`}>Heading</h2>
export const raw500 = <p className="font-medium">Label</p>
export const variants = <p className="md:text-[length:calc(14px*var(--canvas-label-scale,1))] hover:leading-5 text-[color:var(--text-body)]">Text</p>
export const aliases = <p className={typo(TYPE.body)}>Text</p>
export const svg = <text fontSize="12" fontWeight="400" />
export const prose = <p>Use font-medium to reproduce this historical example.</p>
