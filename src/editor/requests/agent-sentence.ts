// The one sentence that the user gives to an agent. It names the guide of the
// project, the `AGENTS.md` that the agent reads first; the agent finds the
// rest there: the folder of the request files, the skill `canvas-apply` and
// the full guide `guide/requests.md`. The path of the guide is relative to the
// root of the app, where the agent works. The skill `canvas-apply` has the form
// in its description (a test checks it).
export function agentSentence(guide: string): string {
  return `Apply the canvas requests as ${guide} says.`
}

// The copy of the guide in an app, from its root (`guideHome` and `guideName` of
// `tools/project.ts`).
export const guidePath = 'canvas/AGENTS.md'

// The sentence of an app, which "Copy for the agent" copies: on the canvas and
// on the panel of the page of the prototype.
export const appSentence = agentSentence(guidePath)

// The guide in the repository of the tool, as its own `AGENTS.md` writes the
// sentence; `canvas init` puts `guidePath` in its place.
export const toolGuidePath = 'AGENTS.md'

// The sentence of an older version of the tool, which named the folder of the
// requests. A user can still type it, thus the skill `canvas-apply` takes it
// too (a test checks it).
export const olderAgentSentence = 'Apply the canvas requests in .canvas/requests/ as AGENTS.md says.'
