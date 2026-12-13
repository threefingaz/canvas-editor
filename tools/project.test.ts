import { mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  contextFile,
  diskCase,
  handoffFolder,
  hostProblem,
  isApp,
  isInnerPath,
  isInside,
  isInstalled,
  noProjectText,
  folderProblem,
  parentOf,
  projectRoot,
  projectVariable,
  relativePath,
  samePath,
  shellProblem,
  slashes,
  sourcesFolder,
  toolRoot,
} from './project.ts'

// A file system of the paths in the list.
function files(...paths: string[]): (path: string) => boolean {
  const set = new Set(paths)
  return (path) => set.has(path)
}

test('the places of the input material, the context and the handoff are the ones of the guide', () => {
  const agents = readFileSync(join(toolRoot, 'AGENTS.md'), 'utf8')
  for (const place of [`\`${sourcesFolder}/`, `\`${contextFile}\``, `\`${handoffFolder}/`]) expect(agents).toContain(place)
})

describe('projectRoot', () => {
  const tool = '/tools/canvas-editor'

  test('the option first, relative to the current folder', () => {
    const env = { [projectVariable]: '/other' }
    expect(projectRoot('web', env, '/work/app', tool, files())).toBe('/work/app/web')
    expect(projectRoot('/abs/project/', env, '/work/app', tool, files())).toBe('/abs/project')
    expect(projectRoot('../app', {}, '/work/editor', tool, files())).toBe('/work/app')
  })

  test('then the variable, relative to the current folder', () => {
    expect(projectRoot(null, { [projectVariable]: '/work/app' }, '/x', tool, files())).toBe('/work/app')
    expect(projectRoot(null, { [projectVariable]: 'app' }, '/work', tool, files())).toBe('/work/app')
    // An empty variable counts as none.
    expect(projectRoot(null, { [projectVariable]: '' }, '/x', tool, files())).toBeNull()
  })

  test('then the nearest folder upward that is an app', () => {
    const exists = files('/work/app/vite.config.ts', '/work/package.json', '/work/index.html')
    expect(projectRoot(null, {}, '/work/app', tool, exists)).toBe('/work/app')
    expect(projectRoot(null, {}, '/work/app/src/deep', tool, exists)).toBe('/work/app')
    expect(projectRoot(null, {}, '/work/other', tool, exists)).toBe('/work')
    expect(projectRoot(null, {}, '/elsewhere', tool, exists)).toBeNull()
  })

  test('never the folder of the tool, also from a folder in it', () => {
    const exists = files(`${tool}/package.json`, `${tool}/index.html`, `${tool}/sample/vite.config.ts`)
    expect(projectRoot(null, {}, `${tool}/tools`, tool, exists)).toBeNull()
    expect(projectRoot(null, {}, tool, `${tool}/`, exists)).toBeNull()
    expect(projectRoot(null, {}, `${tool}/sample/src`, tool, exists)).toBe(`${tool}/sample`)
  })
})

describe('isApp', () => {
  test('a config of Vite with each ending, or a package.json next to an index.html', () => {
    for (const end of ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs']) expect(isApp('/a', files(`/a/vite.config.${end}`))).toBe(true)
    expect(isApp('/a', files('/a/package.json', '/a/index.html'))).toBe(true)
    expect(isApp('/a', files('/a/package.json'))).toBe(false)
    expect(isApp('/a', files('/a/index.html'))).toBe(false)
  })
})

describe('shellProblem', () => {
  test('only the part of the path that goes into the command counts', () => {
    expect(shellProblem('/w/app', '/w/editor')).toBeNull()
    expect(shellProblem('/w/$x/app', '/w/$x/app/node_modules/canvas-editor')).toBeNull()
    expect(shellProblem('/w/app', '/w/a$b/editor')).toContain('a$b')
  })
})

describe('isInside', () => {
  test('the folder and each path in it, not a folder with the same start', () => {
    expect(isInside('/a/b', '/a/b')).toBe(true)
    expect(isInside('/a/b/c', '/a/b')).toBe(true)
    expect(isInside('/a/b/c', '/a/b/')).toBe(true)
    expect(isInside('/a/bc', '/a/b')).toBe(false)
  })

  test('with no regard to the case of the letters where the file system has none', () => {
    expect(isInside('/A/B/c', '/a/b', true)).toBe(true)
    expect(isInside('/A/Bc', '/a/b', true)).toBe(false)
    expect(isInside('/A/B/c', '/a/b', false)).toBe(false)
  })

  test('with the backslash of Windows and a / at the end', () => {
    expect(isInside('/work/app', '/work/app/')).toBe(true)
    expect(isInside('C:\\work\\app\\sub', 'C:/work/app')).toBe(true)
  })
})

describe('diskCase', () => {
  // On a file system that keeps the case apart, a different case is no folder.
  test.skipIf(process.platform === 'linux')('a folder in a different case gets the case of the disk; a missing folder stays', () => {
    const folder = slashes(join(realpathSync.native(mkdtempSync(join(tmpdir(), 'canvas-case-'))), 'Work'))
    mkdirSync(folder)
    expect(diskCase(folder.toLowerCase())).toBe(folder)
    expect(diskCase(folder)).toBe(folder)
    expect(diskCase(`${folder}/missing`)).toBe(`${folder}/missing`)
    // A folder that is not there yet gets the case of its parent.
    expect(diskCase(`${folder.toLowerCase()}/missing/Canvas`)).toBe(`${folder}/missing/Canvas`)
  })
})

describe('isInnerPath', () => {
  test('a relative path in its folder, not one that leaves it', () => {
    expect(isInnerPath('screens/a.tsx')).toBe(true)
    expect(isInnerPath('a..b/c')).toBe(true)
    expect(isInnerPath('')).toBe(false)
    expect(isInnerPath('/a')).toBe(false)
    expect(isInnerPath('\\a')).toBe(false)
    expect(isInnerPath('\\\\server\\share')).toBe(false)
    expect(isInnerPath('C:a')).toBe(false)
    expect(isInnerPath('a/../b')).toBe(false)
    expect(isInnerPath('a\\..\\b')).toBe(false)
    expect(isInnerPath('a\0b')).toBe(false)
  })
})

describe('slashes and folderProblem', () => {
  test('slashes gives / between the parts and no / at the end', () => {
    expect(slashes('C:\\work\\app\\')).toBe('C:/work/app')
    expect(slashes('/work/app/')).toBe('/work/app')
    expect(slashes('/')).toBe('/')
    expect(toolRoot.endsWith('/')).toBe(false)
  })

  test('a project that is not a folder is a problem', () => {
    expect(folderProblem('/work/app', () => true)).toBeNull()
    expect(folderProblem('/work/none', () => false)).toBe('The project folder /work/none does not exist or is not a folder.')
  })
})

describe('an installed tool and a root that is too wide', () => {
  test('a tool below node_modules is installed', () => {
    expect(isInstalled('/w/app/node_modules/canvas-editor')).toBe(true)
    expect(isInstalled('C:\\w\\node_modules\\canvas-editor')).toBe(true)
    expect(isInstalled('/w/canvas-editor')).toBe(false)
  })

  test('the message for no project names the folder and the option', () => {
    expect(noProjectText('/w/x/')).toContain('from /w/x upward')
    expect(noProjectText('/w/x/')).toContain('--project')
  })

  test('the home folder and the root of the file system are no project', () => {
    expect(hostProblem('/Users/me', '/Users/me')).toContain('The project would be /Users/me')
    expect(hostProblem('/', '/Users/me')).toContain('The project would be /')
    expect(hostProblem('/Users/me/app', '/Users/me')).toBeNull()
    // A folder above the home folder holds it.
    expect(hostProblem('/Users', '/Users/me')).toContain('The project would be /Users')
    expect(hostProblem('C:/Users', 'C:\\Users\\me')).toContain('The project would be C:/Users')
    expect(hostProblem('/Users/meet', '/Users/me')).toBeNull()
  })

  test('the home folder in a different case is no project where the file system has no case', () => {
    expect(hostProblem('/users/ME', '/Users/me', true)).toContain('The project would be /users/ME')
    expect(hostProblem('/users/ME', '/Users/me', false)).toBeNull()
  })

  test('the root of a drive of Windows is no project', () => {
    expect(hostProblem('C:/', 'C:/Users/me')).toContain('The project would be C:/')
    expect(hostProblem('C:\\', 'C:/Users/me')).toContain('The project would be C:/')
    expect(hostProblem('C:/work', 'C:/Users/me')).toBeNull()
  })
})

describe('samePath', () => {
  test('one folder with either slash, and with no case where the file system has none', () => {
    expect(samePath('/work/Tool', '/work/Tool/', false)).toBe(true)
    expect(samePath('C:\\work\\tool', 'C:/work/tool', false)).toBe(true)
    expect(samePath('/work/tool', '/Work/Tool', false)).toBe(false)
    expect(samePath('/work/tool', '/Work/Tool', true)).toBe(true)
    expect(samePath('/work/tool', '/work/tool-2', true)).toBe(false)
  })
})

describe('relativePath', () => {
  test('a relative path on one drive, the path itself across two drives', () => {
    expect(relativePath('/work/app/canvas', '/work/editor')).toBe('../../editor')
    expect(relativePath('C:/work/app', 'C:/tools/editor')).toBe('../../tools/editor')
    expect(relativePath('C:/work/app', 'D:/tools/editor')).toBe('D:/tools/editor')
  })

  test('a drive letter has no case', () => {
    expect(relativePath('c:/work/app/canvas', 'C:/work/editor')).toBe('../../editor')
    expect(relativePath('C:/work/app', 'c:/work/app/canvas')).toBe('canvas')
    expect(relativePath('c:/work/app', 'D:/tools')).toBe('D:/tools')
  })
})

describe('parentOf', () => {
  test('the parent of a folder, and null at a root', () => {
    expect(parentOf('/a/b')).toBe('/a')
    expect(parentOf('/a')).toBe('/')
    expect(parentOf('/')).toBeNull()
  })

  test('a drive of Windows ends at its root, not at a relative folder', () => {
    expect(parentOf('C:/work/app')).toBe('C:/work')
    expect(parentOf('C:/work')).toBe('C:/')
    expect(parentOf('C:/')).toBeNull()
    expect(parentOf('C:')).toBeNull()
  })
})
