// The templates of the files that the tool writes into a project.

import { posix } from 'node:path'
import type { Disk } from './disk.ts'

// The folder of the templates of a project, in the tool.
export const templatesFolder = 'tools/templates'

// Fills the `{{name}}` parts of a template.
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!(name in values)) throw new Error(`The template has no value for ${name}.`)
    return values[name]
  })
}

// The text of a template of the tool.
export function template(disk: Disk, tool: string, name: string): string {
  const text = disk.read(posix.join(tool, templatesFolder, `${name}.template`))
  if (text === null) throw new Error(`The template ${templatesFolder}/${name}.template of the tool is missing.`)
  return text
}
