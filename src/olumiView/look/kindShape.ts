export const KIND_SHAPE = {
  question: 'bg-text-light [clip-path:polygon(50%_0,93%_25%,93%_75%,50%_100%,7%_75%,7%_25%)]',
  aim: 'bg-goal [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]',
  option: 'bg-option rounded-sm scale-[0.86]',
  factor: 'bg-factor rounded-full',
  risk: 'bg-danger [clip-path:polygon(4%_10%,96%_10%,50%_95%)]',
  item: 'border border-panel-border bg-canvas rounded-full',
} as const

export type Family = keyof typeof KIND_SHAPE
