// The virtual module of `tools/prototype-plugin.ts` in the server and the
// build of the app: the screens, and the loader of each screen file by its id
// (none for an app with its own router).
declare module 'virtual:canvas-prototype' {
  export const screens: import('./route.ts').PrototypeScreen[]
  export const modules: Record<string, () => Promise<{ default: import('react').ComponentType }>>
  // `base` of the Vite config of the app.
  export const base: string
}
