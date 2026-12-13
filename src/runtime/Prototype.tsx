// `<Prototype />`: the screens of the app, one at a time, by the hash of the
// address (`#/<screen id>`), and the list of them when the address names
// none. The app renders it in its own shell:
//
//   createRoot(root).render(
//     <Theme>
//       <Prototype />
//     </Theme>,
//   )
//
// An app with its own router does not need it.

import { createElement, lazy, Suspense, useEffect, useSyncExternalStore, type ReactElement } from 'react'
import { modules, screens } from 'virtual:canvas-prototype'
import { markPrototype, markReady } from './marks.ts'
import { RenderError } from './RenderError.tsx'
import { changesPage, flowGroups, flowTitle, hashOf, indexTitle, ownRouter, routeOf, unknownTitle, type Route } from './route.ts'
import { screenHash, screenPrefix } from './screen-link.ts'

// One element for each screen, of a lazy component: it loads the module only
// when it renders the first time.
const elements = new Map<string, ReactElement>(Object.entries(modules).map(([id, load]) => [id, createElement(lazy(load))]))

// The hash of the page that shows. A place on the page (`#top`) keeps it.
let page = window.location.hash
function subscribe(listener: () => void) {
  const onChange = () => {
    const hash = hashOf(window.location.href)
    if (!changesPage(hash) || hash === page) return
    page = hash
    window.scrollTo(0, 0)
    listener()
  }
  // A change of the hash between the first render and now.
  onChange()
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

// At the load of the module, thus before the shell of the app renders. The
// module is in an app with its own router too (`index.ts` exports it next to
// `useControl`): such a page gets no ready mark, thus it must not promise one.
if (!ownRouter(screens)) markPrototype(document.documentElement)

// Says that the screen is on the page: it mounts with the screen, after its
// module is there.
function Ready({ screen }: { screen: string }) {
  useEffect(() => markReady(document, screen), [screen])
  return null
}

function titleOf(route: Route<{ title: string }>): string {
  if (route.kind === 'screen') return route.screen.title
  return route.kind === 'index' ? indexTitle : unknownTitle
}

export function Prototype() {
  const hash = useSyncExternalStore(subscribe, () => page)
  const route = routeOf(hash, screens)
  const title = titleOf(route)
  useEffect(() => {
    document.title = title
  }, [title])

  if (route.kind === 'index') return <Index />
  const element = route.kind === 'screen' ? elements.get(route.screen.id) : undefined
  if (route.kind === 'unknown' || element === undefined) return <Unknown address={hash} />
  const { id } = route.screen
  return (
    <RenderError key={id} screen={id}>
      <Suspense fallback={null}>
        {element}
        <Ready screen={id} />
      </Suspense>
    </RenderError>
  )
}

// The list has plain styles of its own: no library, and nothing that a style
// of the app could not change.
const pageStyle = { boxSizing: 'border-box', maxWidth: 768, margin: '0 auto', padding: '48px 24px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 } as const
const listStyle = { margin: 0, padding: 0, listStyle: 'none' } as const
const linkStyle = { display: 'block', padding: '8px 0' } as const

function Index() {
  const flows = flowGroups(screens)
  return (
    <main style={pageStyle}>
      <h1>{indexTitle}</h1>
      {flows.length === 0 ? <p>There is no screen yet.</p> : null}
      {flows.map(({ flow, screens: list }) => (
        <section key={flow}>
          <h2>{flowTitle(flow)}</h2>
          <ul style={listStyle}>
            {list.map(({ id, title }) => (
              <li key={id}>
                <a href={screenHash(id)} style={linkStyle}>
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

function Unknown({ address }: { address: string }) {
  return (
    <main style={pageStyle}>
      <h1>{unknownTitle}</h1>
      <p>No screen has the address “{address}”.</p>
      <p>
        <a href={screenPrefix}>All screens</a>
      </p>
    </main>
  )
}
