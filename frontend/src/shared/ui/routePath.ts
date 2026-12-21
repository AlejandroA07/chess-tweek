// The router path of an app address. The app keeps `#/…` addresses (spec decision 33) and its route
// helpers build them; a React Router `<Link to>` takes the path after the `#`.
export function routePath(href: string): string {
  return href.startsWith('#') ? href.slice(1) : href
}
